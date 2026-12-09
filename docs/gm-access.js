// Local view preferences only: these hashes and all site code are public.
export const defaultGms = [
  {username:'Primary',salt:'59dbc5f5886605117c4476972c1ec194',hash:'2a5e7d69dc042ef608080e02b1b5b423c41dab517986956aafd76ed04de81bf6'},
  {username:'Marx',salt:'fe02b029d0a89feacecd85a2da78c819',hash:'247ff9898f42aedbc64e0820c4f84752d8444b7bceb27dd1241983a037cd5eaf'},
  {username:'Kriz',salt:'af429314034901fec37fb3a268f06b62',hash:'5e31bae5fe227242f8bfc2ca89b9fc73a6a58c649be3d06a6c9246df8529f634'}
];
export const gmName = value => String(value || '').trim().toLowerCase();
export const findGm = (registry, username) => registry.find(entry => gmName(entry.username) === gmName(username));
export const validGmName = name => /^[a-z0-9][a-z0-9 _-]{0,31}$/i.test(name);
const hex = bytes => Array.from(bytes, b => b.toString(16).padStart(2,'0')).join('');
const unhex = value => Uint8Array.from(value.match(/../g), byte => parseInt(byte,16));
export async function passwordHash(password, salt) {
  const key = await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveBits']);
  return hex(new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',salt:unhex(salt),iterations:210000,hash:'SHA-256'},key,256)));
}
export async function verifyGm(registry, username, password) {
  const entry = findGm(registry,username);
  return !!entry && await passwordHash(password,entry.salt) === entry.hash;
}
export async function makeGm(username, password) {
  username = username.trim();
  if (!validGmName(username) || typeof password !== 'string' || password.length < 8 || password.length > 256) throw Error('Use a valid username and a password of 8–256 characters.');
  const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
  return {username,salt,hash:await passwordHash(password,salt)};
}
export function removeGm(registry, username) {
  if (!findGm(registry,username)) throw Error('GM not found.');
  if (registry.length <= 1) throw Error('The last GM cannot be removed.');
  return registry.filter(entry => gmName(entry.username) !== gmName(username));
}
export function validRegistry(value) {
  return Array.isArray(value) && value.length > 0 && value.length <= 100 && value.every(e => e && validGmName(e.username) && /^[a-f0-9]{32}$/.test(e.salt) && /^[a-f0-9]{64}$/.test(e.hash)) && new Set(value.map(e => gmName(e.username))).size === value.length;
}
