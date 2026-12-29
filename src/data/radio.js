import { createHash } from 'node:crypto'
import discography from '@tyleretters/discography'
import { buildRadio } from '../../lib/radio.js'

const channels = buildRadio(discography)

export default {
  channels,
  // For `?ver=` on radio.json, like lib/assetVersion.js for files.
  version: createHash('sha256')
    .update(JSON.stringify(channels))
    .digest('hex')
    .slice(0, 10),
}
