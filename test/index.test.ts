import { describe, it, expect, beforeEach } from 'vitest';
import { verifyConditions } from '../src/index.js';
import type { PluginContext } from '@vmvarela/semantic-release-shared';

const validConfig = { pkgname: 'my-cli', pkgbuild_template: 'PKGBUILD.hbs' };
const baseContext: PluginContext = {
  logger: { log: () => {}, error: () => {} },
  nextRelease: { version: '1.0.0' },
  branch: { name: 'main' },
  repositoryUrl: 'https://github.com/vmvarela/my-cli',
  env: {},
  cwd: '/tmp/test',
};

describe('aur', () => {
  beforeEach(() => { delete process.env.GH_TOKEN; delete process.env.GITHUB_TOKEN; });

  it('rejects missing token', async () => {
    await expect(verifyConditions(validConfig, baseContext)).rejects.toThrow(/GH_TOKEN/);
  });

  it('rejects missing AUR_SSH_KEY', async () => {
    const ctx = { ...baseContext, env: { GH_TOKEN: 'test' } };
    await expect(verifyConditions(validConfig, ctx)).rejects.toThrow(/AUR_SSH_KEY/);
  });

  it('accepts GH_TOKEN and AUR_SSH_KEY via context.env', async () => {
    const ctx = { ...baseContext, env: { GH_TOKEN: 'test', AUR_SSH_KEY: 'test-key' } };
    await expect(verifyConditions(validConfig, ctx)).resolves.toBeUndefined();
  });

  it('accepts GITHUB_TOKEN and AUR_SSH_KEY via context.env', async () => {
    const ctx = { ...baseContext, env: { GITHUB_TOKEN: 'test', AUR_SSH_KEY: 'test-key' } };
    await expect(verifyConditions(validConfig, ctx)).resolves.toBeUndefined();
  });

  it('rejects empty config', async () => {
    await expect(verifyConditions({}, baseContext)).rejects.toThrow();
  });
});
