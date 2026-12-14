export const ROLE = {
  client: 'client',
  contractor: 'contractor'
}

export const PROJECT = {
  requested: 'requested',
  quoted: 'quoted',
  countered: 'countered',
  accepted: 'accepted',
  canceled: 'canceled',
  rejected: 'rejected'
}

export const AWAITING_QUOTE = [PROJECT.requested, PROJECT.countered]
export const OPEN_PROJECTS = [...AWAITING_QUOTE, PROJECT.quoted]

export const RESPONSE = {
  accept: 'accept',
  counter: 'counter',
  reject: 'reject',
  cancel: 'cancel'
}

export const ORDER = {
  scheduled: 'scheduled',
  inProgress: 'in_progress',
  completed: 'completed',
  canceled: 'canceled'
}
