import { insert, TABLE } from './db.js'
import { check } from './errors.js'
import { object, Type, pathId, choice } from './schema.js'
import { ROLE, OPEN_PROJECTS } from './workflow.js'

const PHOTO_PATH = '/photos'
const MAX_PHOTOS = 5
const MIB = 1024 * 1024
const MAX_BYTES = 2 * MIB
const ENCODING = 'base64'
const SIGNATURES = {
  'image/jpeg': Buffer.from('ffd8ff', 'hex'),
  'image/png': Buffer.from('89504e470d0a1a0a', 'hex')
}

const photo = object({
  mime: choice(...Object.keys(SIGNATURES)),
  data: Type.String({
    description: 'Base64 image without data URL prefix, up to 2 MiB',
    maxLength: 4 * Math.ceil(MAX_BYTES / 3)
  })
})

export const photoRoutes = [
  {
    method: 'POST',
    path: PHOTO_PATH,
    summary: 'Attach one of up to five images',
    role: ROLE.client,
    body: photo,
    bodyLimit: 3 * MIB,
    handler: attachPhoto
  },
  {
    method: 'GET',
    path: PHOTO_PATH,
    summary: 'Read a project photo by photo_id',
    querystring: object({ photo_id: pathId }),
    response: photo,
    handler: getPhoto
  }
]

const SELECT_SLOTS = 'SELECT slot FROM photos WHERE project_id=?'
const SELECT_IMAGE = 'SELECT mime,data FROM photos WHERE project_id=? AND id=?'
const PHOTO_ERROR = {
  closed: 'Project closed',
  limit: 'Photo limit reached',
  invalid: 'Invalid image',
  missing: 'Unknown photo'
}

async function attachPhoto(db, { project, body }) {
  check(OPEN_PROJECTS.includes(project.status), PHOTO_ERROR.closed)
  const data = decodeImage(body)
  const slots = await db.query(SELECT_SLOTS, [project.id])
  check(slots.length < MAX_PHOTOS, PHOTO_ERROR.limit)

  const id = await insert(db, TABLE.photos, {
    project_id: project.id,
    slot: slots.length + 1,
    mime: body.mime,
    data
  })
  return { id }
}

function decodeImage({ mime, data }) {
  const bytes = Buffer.from(data, ENCODING)
  const signature = SIGNATURES[mime]
  const validEncoding = bytes.length <= MAX_BYTES && bytes.toString(ENCODING) === data
  const validSignature = bytes.subarray(0, signature.length).equals(signature)
  check(validEncoding && validSignature, PHOTO_ERROR.invalid, 400)
  return bytes
}

async function getPhoto(db, { project, query }) {
  const [photo] = await db.query(SELECT_IMAGE, [project.id, query.photo_id])
  check(photo, PHOTO_ERROR.missing, 404)
  return { mime: photo.mime, data: photo.data.toString(ENCODING) }
}
