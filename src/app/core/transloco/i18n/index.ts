import { academics } from './academics';
import { ai } from './ai';
import { assess } from './assess';
import { auth } from './auth';
import { chat } from './chat';
import { builder } from './builder';
import { common } from './common';
import { platformConsole } from './console';
import { landing } from './landing';
import { legal } from './legal';
import { insights } from './insights';
import { learn } from './learn';
import { market } from './market';
import { overview } from './overview';
import { portal } from './portal';
import { staff } from './staff';
import { workspace } from './workspace';

type Lang = 'ar' | 'en';
type Section = Record<Lang, Record<string, unknown>>;

/** Every feature's texts merged per language (feature keys are top-level, so they never collide). */
const sections: Section[] = [common, auth, staff, portal, learn, assess, builder, workspace, academics, landing, overview, market, platformConsole, legal, insights, ai, chat];

export const translations = {
  ar: Object.assign({}, ...sections.map(s => s.ar)),
  en: Object.assign({}, ...sections.map(s => s.en)),
};
