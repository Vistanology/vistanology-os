import { appConfig, connect, createAuth, databaseConfig, localDirectory } from '../packages/foundation/src/index.js';
import { runMigrations } from '../packages/foundation/src/migration.js';
import { demo, demoCredentials, seedDemo } from '../packages/foundation/src/seed.js';

const command = process.argv[2];
const isTest = process.argv.includes('--test');
if (command !== 'migrate' && command !== 'seed') throw new Error('Use migrate ou seed.');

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
      await seedDemo(admin.db, auth, password);
      console.log('Contas demonstrativas: ' + [demo.professional.email, demo.receptionist.email, demo.operator.email].join(', '));
      console.log('A senha sintética está em ' + file);
    } finally {
      await app.close();
    }
  }
} finally {
  await admin.close();
}
