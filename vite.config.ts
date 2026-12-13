/// <reference types="vitest" />
import { defineConfig } from 'vite'
import { fileURLToPath, URL } from 'node:url'
import { configDefaults } from 'vitest/config'

const lucidWebEntry = fileURLToPath(
  new URL('node_modules/lucid-cardano/web/mod.js', import.meta.url),
)

export default defineConfig({
  root: '.',
  base: './',
  resolve: {
    // lucid-cardano ships an explicit browser build. Use it for the Vite
    // application instead of bundling the Node-oriented npm entry, which
    // pulls node-fetch and Node built-ins into the browser graph.
    alias: {
      'lucid-cardano': lucidWebEntry,
    },
  },
  build: {
    outDir: 'dist',
    target: 'esnext',
    rollupOptions: {
      input: {
        home: 'index.html',
        immortal: 'web/index.html',
        protocol: 'web/protocol.html',
        algorithm: 'web/algorithm.html',
        mathematics: 'web/mathematics.html',
        code: 'web/code.html',
        adapters: 'web/adapters.html',
        ecosystem: 'web/ecosystem.html',
      live: 'live.html',
      'first-user': 'first-user.html',
      timeline: 'timeline.html',
      research: 'web/research.html',
      playground: 'playground.html',
      'verification-lab': 'web/verification-lab.html',
      'state-explorer': 'state-explorer.html',
      'threat-model': 'threat-model.html',
        governance: 'web/governance.html',
        documentation: 'web/documentation.html',
        community: 'web/community.html',
        status: 'web/status.html',
    read: 'web/read.html',
    map: 'web/map.html',
        dapp: 'dapp.html',
        treasury: 'preprod-treasury.html',
      },
    },
  },
  test: {
    exclude: [
      ...configDefaults.exclude,
      // Plain node:test scripts; CI runs them with `npx tsx <file>`.
      'src/__tests__/b1-invariants.test.ts',
      'src/__tests__/economic-admission-input-binding.test.ts',
      'src/__tests__/immortal-cardano-adapter-conformance.test.ts',
      'src/__tests__/immortal-cardano-replay.test.ts',
      'src/__tests__/immortal-prerich-reveal-transaction-fixture.test.ts',
      'src/__tests__/preSnekDecoder.test.ts',
      'src/__tests__/reference-cardano-differential.test.ts',
      'relayer/preprodIssueObservationReader.test.js',
      // CommonJS suites that call require('vitest'), which Vitest rejects.
      'relayer/authoritativeIssueRefinementEnvelope.test.js',
      'relayer/issueAdmissionProvider.test.js',
      'relayer/preprodIssueObservationProvider.test.js',
      'relayer/__tests__/attention*.test.js',
      // Suites for modules or syntax that exist only on
      // work/immortal-green-closure; re-enable when main is realigned.
      'relayer/preprodIssueAdmissionProvider.test.mjs',
      'relayer/preprodIssueObservation.test.js',
      'PRE-RICH/tests/conformance/GenesisTreasuryAdmission.test.ts',
      'PRE-RICH/tests/conformance/PreRichHysteresisBinding.test.ts',
      'Adapter/CARDANO/runtime/__tests__/AuthoritativeIssueAdmission.test.ts',
    ],
  },
})