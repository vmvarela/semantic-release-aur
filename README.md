# @vmvarela/semantic-release-aur

Publish packages to the Arch User Repository (AUR) during semantic-release.

Generates a `PKGBUILD` from a template in the `prepare` step, then dispatches a
GitHub workflow to push to AUR via SSH in the `publish` step.

## Usage

```yaml
plugins:
  - '@vmvarela/semantic-release-aur':
      pkgname: my-cli
      pkgbuild_template: packaging/aur/PKGBUILD.hbs
```

## Config

| Option | Type | Required | Description |
|--------|------|----------|-------------|
| `pkgname` | `string` | yes | AUR package name |
| `pkgbuild_template` | `string` | yes | Path to Handlebars `PKGBUILD` template |

## Template variables

The PKGBUILD template receives these Handlebars variables:

- `{{pkgname}}` — package name from config
- `{{version}}` — release version (e.g. `1.2.3`)
- `{{sourceRepo}}` — source repository URL (without `.git` suffix)

Example `PKGBUILD.hbs`:

```bash
# Maintainer: Your Name <email@example.com>
# Contributor: Your Name <email@example.com>

pkgname={{pkgname}}
pkgver={{version}}
pkgrel=1
pkgdesc="My CLI tool"
arch=('x86_64' 'aarch64')
url="{{sourceRepo}}"
license=('MIT')
depends=()
makedepends=()
provides=("${pkgname}")
conflicts=("${pkgname}")

source_x86_64=("${pkgname}-${pkgver}-x86_64-unknown-linux-gnu.tar.gz::${url}/releases/download/v${pkgver}/${pkgname}-x86_64-unknown-linux-gnu.tar.gz")
source_aarch64=("${pkgname}-${pkgver}-aarch64-unknown-linux-gnu.tar.gz::${url}/releases/download/v${pkgver}/${pkgname}-aarch64-unknown-linux-gnu.tar.gz")

sha256sums_x86_64=('SKIP')
sha256sums_aarch64=('SKIP')

package() {
  install -Dm755 "${srcdir}/${pkgname}" "${pkgdir}/usr/bin/${pkgname}"
}
```

## Requirements

- `GH_TOKEN` or `GITHUB_TOKEN` environment variable set
- `AUR_DISPATCH_REPO` env var (optional, defaults to `vmvarela/aur-packages`)
- `semantic-release` ^24
- Node >= 24
