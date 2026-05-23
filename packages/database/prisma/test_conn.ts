import { PrismaClient } from '.prisma/client';
import { Prisma} from '.prisma/client';

const prisma = new PrismaClient({
  log: ['warn', 'error', 'info'],
});

async function main() {
  console.log('Prisma client initialized');
  
  // Force engine paths
  const clientMajor = process.version.split('.')[0].replace('v','');
  console.log(`Node.js ${process.version}`);
  console.log(`Prisma engine: ${prisma._engineConfig}`);
  
  // Try to get version information
  try {
    const version = await prisma.\$queryRaw<[{version: string}]>`SELECT version()`;
    console.log('PostgreSQL version:', version[0]?.version);
  } catch(e) {
    console.error('Query error:', e);
  }
  
  await prisma.\$disconnect();
}

main().catch(e => { console.error(e); process.exit(1); });
