import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  DESK_WORLD_GLB_ASSETS,
  HERO_GLB_SLOTS,
  SKYBOX_PANORAMAS,
  TRAIN_JOURNEY_MAP_TEXTURE_URL,
  getPreloadGlbsForWorld,
} from '../src/core/AssetCatalog';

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

  it('verifies all 4 custom 360 skybox panoramas and vintage journey map texture exist', () => {
    const urls = [...Object.values(SKYBOX_PANORAMAS), TRAIN_JOURNEY_MAP_TEXTURE_URL];
    for (const relUrl of urls) {
      const cleanRel = relUrl.replace(/^\.\//, '');
      const fullPath = resolve(process.cwd(), 'public', cleanRel);
      expect(existsSync(fullPath), `Missing visual asset: ${fullPath}`).toBe(true);
      const buf = readFileSync(fullPath);
      expect(buf.length).toBeGreaterThan(20_000);
    }
  });

  it('registers and verifies all 16 compressed Hero GLB assets on disk', () => {
    const entries = Object.entries(HERO_GLB_SLOTS);
    expect(entries).toHaveLength(16);
    for (const [slot, relUrl] of entries) {
      expect(relUrl, `Hero slot ${slot} should be populated`).toBeTruthy();
      const fullPath = resolve(process.cwd(), 'public', (relUrl as string).replace(/^\.\//, ''));
      expect(existsSync(fullPath), `Missing Hero GLB: ${fullPath}`).toBe(true);
      const buf = readFileSync(fullPath);
      expect(buf.subarray(0, 4).toString('ascii')).toBe('glTF');
      expect(buf.readUInt32LE(4)).toBe(2);
      expect(buf.readUInt32LE(8)).toBe(buf.length);
      expect(buf.length, `Hero GLB ${slot} exceeds 2.5MB WebGL budget`).toBeLessThan(2.5 * 1024 * 1024);
    }
    expect(getPreloadGlbsForWorld('desk').length).toBeGreaterThanOrEqual(9);
  });
});
