// Authorization primitives for future verified identities. Never trust roles from request bodies.
const permissions={owner:['workspace:manage','members:manage','config:write','conversation:write','conversation:read'],admin:['members:manage','config:write','conversation:write','conversation:read'],agent:['conversation:write','conversation:read'],viewer:['conversation:read']};
export function canAccess(identity, membership, workspaceId, permission){
 return Boolean(identity?.uid && identity.verified===true && typeof workspaceId==='string' && workspaceId.length>0 && membership?.uid===identity.uid && membership.workspaceId===workspaceId && membership.active===true && Object.hasOwn(permissions,membership.role) && permissions[membership.role].includes(permission));
}
