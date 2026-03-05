require('dotenv').config();

const { runDailyCheckinJob } = require('../services/scheduler');

async function main() {
  const arrivalDate = process.argv[2]; // optional YYYY-MM-DD
  const result = await runDailyCheckinJob({ arrivalDate });
  console.log(result);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

