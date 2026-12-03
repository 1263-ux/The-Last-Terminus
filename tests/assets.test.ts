import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { DESK_WORLD_GLB_ASSETS } from '../src/core/AssetCatalog';

describe('BelowTheDesk curated GLB asset kit integrity', () => {
  it('verifies all 7 GLB files exist, have valid glTF 2.0 headers, and match expected SHA-256 prefixes', () => {
    expect(DESK_WORLD_GLB_ASSETS).toHaveLength(7);

    for (const spec of DESK_WORLD_GLB_ASSETS) {
      const fullPath = resolve(process.cwd(), 'public/assets/desk-world', spec.filename);
      expect(existsSync(fullPath), `Missing GLB file: ${fullPath}`).toBe(true);

      const buf = readFileSync(fullPath);
      expect(buf.subarray(0, 4).toString('ascii')).toBe('glTF');
      expect(buf.readUInt32LE(4)).toBe(2);
      expect(buf.readUInt32LE(8)).toBe(buf.length);

      const sha = createHash('sha256').update(buf).digest('hex');
      expect(sha.startsWith(spec.sha256Prefix), `SHA mismatch for ${spec.filename}: ${sha}`).toBe(
        true
      );
    }
  });
});
