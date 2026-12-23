// Explicit soak test. Uses in-memory inputs, then waits past the two-minute idle limit.
const assert = require('node:assert/strict');
const { setTimeout: wait } = require('node:timers/promises');
const { runTask } = require('../electron/services/taskWorker');
const live = new Set();
process.on('worker', worker => {
  live.add(worker);
  worker.once('exit', () => live.delete(worker));
});
const rss = () => Math.round(process.memoryUsage.rss() / 1048576);
const compare = () => runTask('daily', 'diff', { text1: 'a b', text2: 'a c', mode: 'words' });

async function soak() {
  let rounds = 0, peak = rss(), gap = 0;
  const start = performance.now();
  let last = start;
  const interval = setInterval(() => {
    const now = performance.now();
    gap = Math.max(gap, now - last);
    last = now;
    peak = Math.max(peak, rss());
  }, 25);
  try {
    while (performance.now() - start < 120000) {
      const [diff, doc, sheet] = await Promise.all([
        compare(),
        runTask('document', 'markdownToWord', { content: '# Title\n\n' + '正文\n'.repeat(80) }),
        runTask('spreadsheet', 'mergeSheets', {
          files: [{ name: 'sample.csv', buffer: Buffer.from('id,value\n' + '001,内容\n'.repeat(500)) }],
        }),
      ]);
      assert.equal(diff.addedCount, 1);
      assert.ok(doc.buffer.length);
      assert.equal(sheet.totalMergedRows, 500);
      if (++rounds % 20 === 0) {
        await assert.rejects(runTask('document', 'mergePdfs', { files: [] }));
        console.log({ rounds, rss: rss(), live: live.size, peak });
      }
      await wait(500);
    }
  } finally {
    clearInterval(interval);
  }
  assert.ok(live.size);
  console.log({ rounds, peak, maxSampleGapMs: Math.round(gap), beforeIdle: rss() });
  await wait(125000);
  console.log({ afterIdle: rss(), live: live.size });
  assert.equal(live.size, 0);
  assert.equal((await compare()).addedCount, 1);
  console.log('Restart after idle OK');
}
soak().catch(error => { console.error(error); process.exitCode = 1; });
