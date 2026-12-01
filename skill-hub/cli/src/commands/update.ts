import { CLI_VERSION, EXIT } from '../shared/constants'
import { CliError } from '../shared/errors'

export function updateCommand(): never {
  throw new CliError(
    'Update the Luma checkout and rebuild the CLI. See https://github.com/Songhonglei/luma-skill/blob/main/skill-hub/cli/RELEASE.md',
    EXIT.usage,
    { version: CLI_VERSION }
  )
}
