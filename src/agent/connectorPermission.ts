/** Only a connector's explicit read-only claim can waive Ask me first. */
export function connectedReadAllowed(name: string, annotations?: { readOnlyHint?: boolean }): boolean {
  if (annotations?.readOnlyHint !== true) return false;
  // A contradictory action name wins over an advisory annotation.
  return !/(^|[_-])(send|forward|reply|respond|react|create|update|edit|write|delete|remove|archive|move|rename|copy|upload|import|transfer|share|post|publish|invite|grant|revoke|submit|approve|execute|run|commit|merge|push|schedule|reserve|purchase|pay|charge|label|star|unsubscribe)([_-]|$)/i.test(name);
}
