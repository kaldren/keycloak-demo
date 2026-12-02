import welcome from './01-welcome.js';
import concepts from './02-concepts.js';
import login from './03-login.js';
import tokens from './04-tokens.js';
import authorization from './05-authorization.js';
import sso from './06-sso.js';
import sessions from './07-sessions.js';
import policies from './08-policies.js';
import machines from './09-machines.js';
import brokering from './10-brokering.js';
import decide from './11-decide.js';

export const chapters = [welcome, concepts, login, tokens, authorization, sso, sessions, policies, machines, brokering, decide];

export const findChapter = (id) => chapters.find((c) => c.id === id);
