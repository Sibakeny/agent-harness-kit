// Where a person's request goes: the form for a new issue in the app's own
// repository. GitHub shows the form and the person posts it there, with their own
// account. The app sends nothing, and the address carries the app's version only:
// the issue is public, so no project path, agent name or error text may be in it.

const FORM = 'https://github.com/Sibakeny/agent-harness-kit/issues/new'

export function requestAddress(version?: string): string {
  const query = new URLSearchParams({ template: 'request.yml' })
  if (version) query.set('version', version)
  return `${FORM}?${query}`
}
