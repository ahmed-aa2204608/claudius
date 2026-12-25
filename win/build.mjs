// Builds Claudius.exe with the .NET SDK (8 or newer) into win/app, where core/os/win.mjs looks for it. Usage: node win/build.mjs [--self-contained]
// Packages and the SDK's own files can be kept elsewhere with NUGET_PACKAGES and DOTNET_CLI_HOME, as usual.
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url)), whole = process.argv.includes('--self-contained')
const chip = process.arch === 'arm64' ? 'arm64' : 'x64', out = path.join(here, 'app')
const args = ['publish', path.join(here, 'Claudius.csproj'), '-c', 'Release', '-o', out, '--nologo', '-v', 'q', '-p:DebugType=none',
  ...(whole ? ['-r', `win-${chip}`, '--self-contained', '-p:PublishSingleFile=true'] : [])]
execFileSync('dotnet', args, { stdio: 'inherit', env: { DOTNET_CLI_TELEMETRY_OPTOUT: '1', DOTNET_NOLOGO: '1', ...process.env } })
console.log(path.join(out, 'Claudius.exe'))
