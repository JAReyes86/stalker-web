// Local view preferences only: these hashes and all site code are public.
// New names carry unusable legacy hash placeholders; login uses the Worker key.
export const defaultGms = [
  {username:'Kiri',salt:'f5da8259346b54271c851fa3bd6509de',hash:'8a683fbde3004129a9e3d36438bac342760a7b021181aca1baeb9c5ce5195a7d'},
  {username:'Marx',salt:'fe02b029d0a89feacecd85a2da78c819',hash:'247ff9898f42aedbc64e0820c4f84752d8444b7bceb27dd1241983a037cd5eaf'},
  {username:'Kriz',salt:'af429314034901fec37fb3a268f06b62',hash:'5e31bae5fe227242f8bfc2ca89b9fc73a6a58c649be3d06a6c9246df8529f634'},
  {username:'Nero',salt:'7bfa42b02385f193c7afa8b971ebd04f',hash:'8586ad5c98854ef6dd49c2dbcb4d206ae494905c67445b6e6c817a2b73f99b3e'},
  {username:'Panzer',salt:'733b0bf62e0815616cd210529fbf2544',hash:'ca13bc8759cdd3700ba9d0451dd56ca55f75984ea33a65c970803f131098c2f8'},
  {username:'Zep',salt:'901c4cd8d89a829f3d1568cc13578afb',hash:'a94b20cbf934563ee5f5a2906a1c5dfcffe5c947b8a07eca5df2c7486c35ff17'},
  {username:'Vader',salt:'43dfd9d33cf484102bc078a7703cfc45',hash:'b3527dfc623eacb1658bec20d54f7482e526a970d348e61521770744f19b6818'},
  {username:'Mich',salt:'8e6dba09a9021703cab5947c936f1d52',hash:'89bb24f4e36be1e42363d9ca5add0d7cb1e8176ae4696faec90c325fce5487d5'},
  {username:'Roach',salt:'fc072695cf075c29342018cd7e6e06dc',hash:'cc8c5eda69c34f11f33e5deea12eb0ce23a021103f0080fbac76c608ba8dc763'}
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
  return Array.isArray(value) && value.length > 0 && value.every(e => e && validGmName(e.username) && /^[a-f0-9]{32}$/.test(e.salt) && /^[a-f0-9]{64}$/.test(e.hash)) && new Set(value.map(e => gmName(e.username))).size === value.length;
}

// Run once per roster version. Existing records, including custom users, win.
export function mergeDefaultGms(registry) {
  const merged = registry.slice();
  for (const entry of defaultGms) if (!findGm(merged, entry.username)) merged.push({...entry});
  return merged;
}
