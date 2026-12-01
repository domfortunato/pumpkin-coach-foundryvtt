import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'

const manifest = JSON.parse(readFileSync(new URL('../../system.json', import.meta.url), 'utf8'))

describe('system.json', () => {
  test("the download is the release of the manifest's own version", () => {
    // Foundry installs what `download` names: a version bumped without it would install the old zip.
    expect(manifest.download).toMatch(new RegExp(`/releases/download/v${manifest.version.replace(/\./g, '[.]')}/system[.]zip$`))
  })

  test('the manifest URL follows the latest release', () => {
    expect(manifest.manifest).toMatch(/\/releases\/latest\/download\/system[.]json$/)
  })

  test('it stands alone: no system it depends on, no upper bound on Foundry', () => {
    expect(manifest.relationships?.systems ?? []).toEqual([])
    expect(manifest.compatibility.maximum).toBeUndefined()
  })
})
