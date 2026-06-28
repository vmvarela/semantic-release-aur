import { AurConfigSchema, exec, template } from '@vmvarela/semantic-release-shared';
import type { AurConfig, PluginContext, PrepareResult } from '@vmvarela/semantic-release-shared';
import { readFile, writeFile, mkdtemp, rm } from 'node:fs/promises';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';

export async function verifyConditions(config: unknown, context: PluginContext): Promise<void> {
  AurConfigSchema.parse(config);
  const token = context.env.GH_TOKEN || context.env.GITHUB_TOKEN;
  if (!token) throw new Error('[aur] GH_TOKEN or GITHUB_TOKEN required');
  if (!context.env.AUR_SSH_KEY) throw new Error('[aur] AUR_SSH_KEY environment variable required');
  context.logger.log('[aur] Config valid');
}

export async function prepare(config: unknown, context: PluginContext): Promise<PrepareResult> {
  const { pkgname, pkgbuild_template } = config as AurConfig;
  const version = context.nextRelease.version;
  const repoUrl = context.repositoryUrl.replace(/\.git$/, '');

  const tplContent = await readFile(path.resolve(context.cwd, pkgbuild_template), 'utf-8');
  const pkgbuild = template.renderString(tplContent, { pkgname, version, sourceRepo: repoUrl });

  const outDir = path.resolve(context.cwd, 'dist');
  mkdirSync(outDir, { recursive: true });

  const pkgbuildPath = path.join(outDir, 'PKGBUILD');
  const srcinfoPath = path.join(outDir, '.SRCINFO');

  writeFileSync(pkgbuildPath, pkgbuild, 'utf-8');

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
  const sshKey = context.env.AUR_SSH_KEY;
  if (!sshKey) throw new Error('[aur] AUR_SSH_KEY required for publish');

  const repoUrl = context.repositoryUrl.replace(/\.git$/, '');
  const pkgbuildDist = path.resolve(context.cwd, 'dist', 'PKGBUILD');
  const pkgbuildContent = await readFile(pkgbuildDist, 'utf-8');

  // Write SSH key to temp file
  const tmpDir = await mkdtemp(path.join(os.tmpdir(), 'aur-ssh-'));
  const keyPath = path.join(tmpDir, 'aur_key');
  await writeFile(keyPath, sshKey, { mode: 0o600 });

  const gitSshCommand = `ssh -i ${keyPath} -o StrictHostKeyChecking=accept-new`;

  // Extend process env with GIT_SSH_COMMAND and git author config
  const gitEnv = {
    ...process.env,
    GIT_SSH_COMMAND: gitSshCommand,
    GIT_AUTHOR_NAME: 'semantic-release-aur',
    GIT_AUTHOR_EMAIL: 'semantic-release-aur@users.noreply.github.com',
    GIT_COMMITTER_NAME: 'semantic-release-aur',
    GIT_COMMITTER_EMAIL: 'semantic-release-aur@users.noreply.github.com',
  } as Record<string, string>;

  try {
    // Clone AUR repo via SSH
    const aurUrl = `ssh://aur@aur.archlinux.org/${pkgname}.git`;
    const cloneDir = path.join(tmpDir, 'aur-repo');
    await exec('git', ['clone', aurUrl, cloneDir], { env: gitEnv });

    // Copy PKGBUILD into cloned repo
    await writeFile(path.join(cloneDir, 'PKGBUILD'), pkgbuildContent);

    // Generate .SRCINFO via makepkg, fallback to manual
    const makepkgResult = await exec('makepkg', ['--printsrcinfo'], { cwd: cloneDir, reject: false });
    if (makepkgResult.exitCode === 0) {
      await writeFile(path.join(cloneDir, '.SRCINFO'), makepkgResult.stdout);
    } else {
      context.logger.log('[aur] makepkg not available, generating basic .SRCINFO');
      const srcinfo = [
        `pkgbase = ${pkgname}`,
        `\tpkgdesc = CLI tool`,
        `\tpkgver = ${version}`,
        `\tpkgrel = 1`,
        `\turl = ${repoUrl}`,
        `\tlicense = MIT`,
        `\tpkgname = ${pkgname}`,
      ].join('\n');
      await writeFile(path.join(cloneDir, '.SRCINFO'), srcinfo + '\n');
    }

    // Commit and push
    await exec('git', ['add', '-A'], { cwd: cloneDir, env: gitEnv });
    await exec('git', [
      '-c', 'user.name=semantic-release-aur',
      '-c', 'user.email=semantic-release-aur@users.noreply.github.com',
      'commit',
      '-m', `chore: update ${pkgname} to v${version}`,
    ], { cwd: cloneDir, env: gitEnv });
    await exec('git', ['push', 'origin', 'master'], { cwd: cloneDir, env: gitEnv });

    context.logger.log(`[aur] Published ${pkgname} v${version} to AUR`);
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
  }

  return { artifacts: [], version };
}
