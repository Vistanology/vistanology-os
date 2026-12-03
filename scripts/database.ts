import { appConfig, connect, createAuth, databaseConfig, localDirectory } from '../packages/foundation/src/index.js';
import { runMigrations } from '../packages/foundation/src/migration.js';
import { seedFullDemo } from '../packages/foundation/src/demo-scenario.js';
import { demo, demoCredentials, seedDemo } from '../packages/foundation/src/seed.js';
import { founderOwner, seedFounder } from './aurora-founder.js';

const command = process.argv[2];
const isTest = process.argv.includes('--test');
if (command !== 'migrate' && command !== 'seed' && command !== 'demo') throw new Error('Use migrate, seed ou demo.');
if (command === 'demo' && isTest) throw new Error('Use o cenário completo no banco local de demonstração.');

const admin = connect(databaseConfig('migration', isTest));
try {
  if (command === 'migrate') {
    await runMigrations(admin.db);
    console.log(isTest ? 'Migrations aplicadas em vista_test.' : 'Migrations aplicadas em vista_dev.');
  } else {
    const settings = appConfig(isTest);
    const app = connect(settings.DATABASE_URL);
    try {
      const { file, password } = await demoCredentials(localDirectory(), isTest);
      const auth = createAuth(app.db, {
        origin: settings.APP_ORIGIN, secret: settings.BETTER_AUTH_SECRET, mail: async () => {},
      });
      if (command === 'demo') {
        if (new URL(settings.DATABASE_URL).pathname !== '/vista_dev') throw new Error('O cenário completo precisa de vista_dev.');
        await seedFullDemo(admin.db, auth, password);
        const created = await seedFounder(admin.db, app.db, auth, password);
        console.log((created ? 'Clínica vazia criada para ' : 'Clínica previamente criada para ') + founderOwner.email);
      } else await seedDemo(admin.db, auth, password);
      console.log('Contas demonstrativas: ' + [demo.professional.email, demo.receptionist.email, demo.operator.email].join(', '));
      console.log('A senha sintética está em ' + file);
    } finally {
      await app.close();
    }
  }
} finally {
  await admin.close();
}
