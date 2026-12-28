// Adds sparse vectors to chunks already stored in Qdrant.
//
//   npm run reindex:sparse -- --dry-run   show what would change
//   npm run reindex:sparse                encode chunks that need it
//   npm run reindex:sparse -- --force     encode every chunk again
//
// It never deletes or recreates anything, and leaves dense vectors untouched.
// It is safe to run again, for example after an interruption.

import 'dotenv/config';
import { getCollectionName } from '../src/config/qdrant.js';
import { reindexSparse } from '../src/services/vector.service.js';

const flags = process.argv.slice(2);
const unknown = flags.filter((flag) => !['--dry-run', '--force'].includes(flag));
if (unknown.length) {
  console.error(`Unknown option(s): ${unknown.join(' ')}`);
  process.exit(1);
}

try {
  const dryRun = flags.includes('--dry-run');
  const result = await reindexSparse({ dryRun, force: flags.includes('--force') });
  console.log(`Collection "${getCollectionName()}": ${result.total} chunk(s), ${result.pending} need sparse vectors.`);
  console.log(dryRun ? 'Dry run: nothing was changed.' : `Updated ${result.updated} chunk(s).`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
