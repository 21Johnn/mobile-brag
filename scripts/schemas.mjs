// Regenerates schemas/ from the validators the code really uses.
import fs from 'node:fs';
import { register } from 'tsx/esm/api';
register();
const { z } = await import('zod');
const [{ ConfigSchema }, { FlowSchema }, { StoryboardSchema }] = await Promise.all(['core/config', 'automation/ui-agent', 'director/director'].map(f => import(`../src/${f}.ts`)));
for (const [n, s] of Object.entries({ config: ConfigSchema, flow: FlowSchema, storyboard: StoryboardSchema })) fs.writeFileSync(new URL(`../schemas/${n}.schema.json`, import.meta.url), JSON.stringify(z.toJSONSchema(s, { io: 'input', unrepresentable: 'any' }), null, 2) + '\n');
process.exit();
