import { AurConfigSchema, exec, template, github } from '@vmvarela/semantic-release-shared';
import type { AurConfig, PluginContext, PrepareResult } from '@vmvarela/semantic-release-shared';
import { readFile, writeFile } from 'node:fs/promises';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

export async function verifyConditions(config: unknown, context: PluginContext): Promise<void> {
  AurConfigSchema.parse(config);
  const token = context.env.GH_TOKEN || context.env.GITHUB_TOKEN;
  if (!token) throw new Error('[aur] GH_TOKEN or GITHUB_TOKEN required');
  context.logger.log('[aur] Config valid');
}

export async function prepare(config: unknown, context: PluginContext): Promise<PrepareResult> {
  const { pkgname, pkgbuild_template } = config as AurConfig;
  const version = context.nextRelease.version;
  const repoUrl = context.repositoryUrl.replace(/\.git$/, '');

  const tplContent = await readFile(path.resolve(context.cwd, pkgbuild_template), 'utf-8');
  const pkgbuild = template.renderString(tplContent, { pkgname, version, sourceRepo: repoUrl });

  // Write PKGBUILD and .SRCINFO
  const outDir = path.resolve(context.cwd, 'dist');
  mkdirSync(outDir, { recursive: true });

  const pkgbuildPath = path.join(outDir, 'PKGBUILD');
  const srcinfoPath = path.join(outDir, '.SRCINFO');

  writeFileSync(pkgbuildPath, pkgbuild, 'utf-8');

  // Generate minimal .SRCINFO
  const srcinfo = [
    `pkgbase = ${pkgname}`,
    `\tpkgdesc = CLI tool`,
    `\tpkgver = ${version}`,
    `\tpkgrel = 1`,
    `\turl = ${repoUrl}`,
    `\tlicense = MIT`,
    `\tpkgname = ${pkgname}`,
  ].join('\n');
  writeFileSync(srcinfoPath, srcinfo + '\n', 'utf-8');

  context.logger.log(`[aur] Generated PKGBUILD and .SRCINFO for ${pkgname} v${version}`);

  return {
    artifacts: [
      { path: 'dist/PKGBUILD', name: 'PKGBUILD', type: 'package' },
      { path: 'dist/.SRCINFO', name: '.SRCINFO', type: 'package' },
    ],
    version,
  };
}

export async function publish(config: unknown, context: PluginContext): Promise<PrepareResult> {
  const { pkgname } = config as AurConfig;
  const version = context.nextRelease.version;
  const repoUrl = (context.env.AUR_DISPATCH_REPO || 'vmvarela/aur-packages') as string;

  await github.dispatchRepoEvent(repoUrl, 'aur-push', {
    pkgname,
    version,
    source_repo: context.repositoryUrl,
  });

  context.logger.log(`[aur] Dispatched aur-push event for ${pkgname} v${version}`);

  return { artifacts: [], version };
}
