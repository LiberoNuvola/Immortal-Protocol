use codec::Encode;
use sp_core::{hashing::blake2_256, Blake2Hasher};
use sp_runtime::StateVersion;
use sp_state_machine::{backend::Backend, prove_read, InMemoryBackend};

use crate::{verify_execution_proof, verify_storage_proof, ExecutionProofInput, StorageProofInput};

/// FRAME's well-known storage key containing the active runtime WASM.
const RUNTIME_CODE_STORAGE_KEY: &[u8] = b":code";

/// Inputs for binding one native Substrate execution proof to the runtime
/// bytes authenticated by the same state root.
pub struct RuntimeBoundExecutionProofInput<'a> {
    /// StateRoot from the exact block header being verified.
    ///
    /// The caller must independently bind this root to the checkpoint and
    /// finalized header. This module does not verify block hashes or finality.
    pub state_root: [u8; 32],
    /// SCALE-encoded read proof for the exact `:code` key at `state_root`.
    pub runtime_code_storage_proof_scale: &'a [u8],
    /// Runtime WASM bytes returned for `:code`; they must match the proof.
    pub runtime_wasm: &'a [u8],
    /// Blake2-256 runtime identity declared by the enclosing evidence packet.
    pub expected_runtime_code_hash: [u8; 32],
    /// SCALE-encoded native Substrate execution proof at the same state root.
    pub execution_proof_scale: &'a [u8],
    pub method: &'a str,
    pub call_data: &'a [u8],
    pub expected_result: &'a [u8],
}

/// Result after both the runtime-code storage proof and native execution proof
/// have passed against the same StateRoot.
#[derive(Debug, PartialEq, Eq)]
pub struct RuntimeBoundExecutionProofResult {
    pub runtime_code_hash: [u8; 32],
    pub execution_result: Vec<u8>,
}

/// Verify the active runtime code and its execution proof against one StateRoot.
///
/// The function enforces this sequence:
/// 1. prove that FRAME `:code` resolves to the supplied runtime WASM under R;
/// 2. compare the authenticated bytes' Blake2-256 identity with the declared hash;
/// 3. execute the native execution proof under the exact same R using those
///    exact authenticated bytes.
///
/// This does not bind R to a block hash, checkpoint, GRANDPA justification or
/// authority transition. Those are mandatory outer-verifier responsibilities.
/// A success from this function alone is not a B3 finality/canonicality result.
pub fn verify_runtime_bound_execution_proof(
    input: RuntimeBoundExecutionProofInput<'_>,
) -> Result<RuntimeBoundExecutionProofResult, String> {
    let runtime_code_hash = verify_runtime_code_binding(&input)?;

    let execution_result = verify_execution_proof(ExecutionProofInput {
        state_root: input.state_root,
        proof_scale: input.execution_proof_scale,
        runtime_wasm: input.runtime_wasm,
        expected_runtime_code_hash: input.expected_runtime_code_hash,
        method: input.method,
        call_data: input.call_data,
        expected_result: input.expected_result,
    })
    .map_err(|error| format!("native execution proof verification failed: {error}"))?;

    Ok(RuntimeBoundExecutionProofResult {
        runtime_code_hash,
        execution_result,
    })
}

/// Authenticate `:code` under the supplied StateRoot and return its digest.
///
/// Kept separate so the storage/runtime binding has a positive unit vector even
/// while the real Materios native execution-proof packet is still unavailable.
fn verify_runtime_code_binding(
    input: &RuntimeBoundExecutionProofInput<'_>,
) -> Result<[u8; 32], String> {
    if input.runtime_wasm.is_empty() {
        return Err("runtime WASM is empty".into());
    }

    verify_storage_proof(StorageProofInput {
        state_root: input.state_root,
        proof_scale: input.runtime_code_storage_proof_scale,
        storage_key: RUNTIME_CODE_STORAGE_KEY,
        expected_value: input.runtime_wasm,
    })
    .map_err(|error| format!("runtime :code storage proof verification failed: {error}"))?;

    let actual_runtime_code_hash = blake2_256(input.runtime_wasm);
    if actual_runtime_code_hash != input.expected_runtime_code_hash {
        return Err(
            "authenticated runtime :code hash does not match expected runtime identity".into(),
        );
    }

    Ok(actual_runtime_code_hash)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn code_storage_fixture(runtime_wasm: &[u8]) -> (Vec<u8>, [u8; 32]) {
        let state_version = StateVersion::default();
        let backend = <InMemoryBackend<Blake2Hasher>>::from((
            vec![(
                None,
                vec![(
                    RUNTIME_CODE_STORAGE_KEY.to_vec(),
                    Some(runtime_wasm.to_vec()),
                )],
            )],
            state_version,
        ));

        let state_root = backend.storage_root(std::iter::empty(), state_version).0;
        let proof = prove_read(backend, &[RUNTIME_CODE_STORAGE_KEY]).expect("runtime code proof");

        (proof.encode(), state_root.into())
    }

    fn input<'a>(
        runtime_wasm: &'a [u8],
        storage_proof: &'a [u8],
        state_root: [u8; 32],
        expected_hash: [u8; 32],
        execution_proof: &'a [u8],
    ) -> RuntimeBoundExecutionProofInput<'a> {
        RuntimeBoundExecutionProofInput {
            state_root,
            runtime_code_storage_proof_scale: storage_proof,
            runtime_wasm,
            expected_runtime_code_hash: expected_hash,
            execution_proof_scale: execution_proof,
            method: "SessionValidatorManagementApi_calculate_committee",
            call_data: &[0x01, 0x02],
            expected_result: &[0x03, 0x04],
        }
    }

    #[test]
    fn authenticates_runtime_code_under_the_exact_state_root() {
        let runtime_wasm = b"synthetic-runtime-code-for-storage-binding";
        let (storage_proof, state_root) = code_storage_fixture(runtime_wasm);
        let expected_hash = blake2_256(runtime_wasm);
        let input = input(
            runtime_wasm,
            &storage_proof,
            state_root,
            expected_hash,
            &[0x00],
        );

        let actual_hash = verify_runtime_code_binding(&input)
            .expect("the :code value must be authenticated by the fixture root");

        assert_eq!(actual_hash, expected_hash);
    }

    #[test]
    fn rejects_runtime_bytes_that_differ_from_authenticated_code() {
        let authenticated_runtime = b"runtime-A";
        let supplied_runtime = b"runtime-B";
        let (storage_proof, state_root) = code_storage_fixture(authenticated_runtime);

        let error = verify_runtime_code_binding(&input(
            supplied_runtime,
            &storage_proof,
            state_root,
            blake2_256(supplied_runtime),
            &[0x00],
        ))
        .expect_err("different runtime bytes must not pass the :code proof");

        assert!(error.contains("authenticated storage value does not match expected value"));
    }

    #[test]
    fn rejects_a_declared_runtime_hash_that_does_not_match_authenticated_code() {
        let runtime_wasm = b"authenticated-runtime";
        let (storage_proof, state_root) = code_storage_fixture(runtime_wasm);

        let error = verify_runtime_code_binding(&input(
            runtime_wasm,
            &storage_proof,
            state_root,
            [0x55; 32],
            &[0x00],
        ))
        .expect_err("wrong declared runtime hash must reject");

        assert_eq!(
            error,
            "authenticated runtime :code hash does not match expected runtime identity"
        );
    }

    #[test]
    fn rejects_the_runtime_code_proof_under_another_state_root() {
        let runtime_wasm = b"authenticated-runtime";
        let (storage_proof, state_root) = code_storage_fixture(runtime_wasm);

        let error = verify_runtime_code_binding(&input(
            runtime_wasm,
            &storage_proof,
            [0x99; 32],
            blake2_256(runtime_wasm),
            &[0x00],
        ))
        .expect_err("a proof from another StateRoot must reject");

        assert!(error.contains("storage proof verification failed"));
    }

    #[test]
    fn requires_a_native_execution_proof_after_runtime_code_binding() {
        let runtime_wasm = b"authenticated-runtime";
        let (storage_proof, state_root) = code_storage_fixture(runtime_wasm);

        let error = verify_runtime_bound_execution_proof(input(
            runtime_wasm,
            &storage_proof,
            state_root,
            blake2_256(runtime_wasm),
            &[],
        ))
        .expect_err("missing native execution proof must fail closed");

        assert_eq!(
            error,
            "native execution proof verification failed: SCALE StorageProof is empty"
        );
    }

    #[test]
    fn rejects_trailing_bytes_in_runtime_code_storage_proof() {
        let runtime_wasm = b"authenticated-runtime";
        let (mut storage_proof, state_root) = code_storage_fixture(runtime_wasm);
        storage_proof.push(0xff);

        let error = verify_runtime_code_binding(&input(
            runtime_wasm,
            &storage_proof,
            state_root,
            blake2_256(runtime_wasm),
            &[0x00],
        ))
        .expect_err("trailing SCALE bytes must reject");

        assert!(error.contains("trailing bytes after SCALE StorageProof"));
    }
}
