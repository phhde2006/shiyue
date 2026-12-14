// Node.js 20+，直接运行 node --test tests/catalog.test.cjs，无需联网或安装依赖。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const vm = require('node:vm');
const engine = new vm.Script(require('node:fs').readFileSync(
  path.join(__dirname, '../core/midi-cloud-catalog.js'), 'utf8'
));

async function localFetch(url) {
  return new Response(await fs.readFile(path.resolve(__dirname, '..', url)));
}

function setup(fetch = localFetch) {
  // 每个用例单独加载浏览器脚本，让缓存和网络模拟相互独立。
  const env = { fetch, Response, Blob, DecompressionStream, AbortController, setTimeout, clearTimeout };
  engine.runInNewContext(env);
  return env.ShiyueCloudCatalog;
}

test('全部索引与分片匹配，曲目 ID 唯一，MIDI 长度与文件头有效', async () => {
  const catalog = setup();
  const mf = await catalog.loadManifest();
  const ids = new Set();
  const packs = new Set();
  for (const category of mf.categories) {
    const tracks = await catalog.loadCategory(category.id);
    assert.equal(tracks.length, category.count);
    for (const track of tracks) {
      assert.ok(!ids.has(track.id), track.id);
      ids.add(track.id);
      packs.add(track.packUrl);
      const buf = await catalog.fetchMidiArrayBuffer(track);
      assert.equal(buf.byteLength, track.len, track.id);
      assert.equal(Buffer.from(buf, 0, 4).toString(), 'MThd', track.id);
    }
  }
  assert.equal(ids.size, mf.totalTracks);
  assert.equal(packs.size, mf.totalPacks);
});

test('按关键词排序，翻页与一次取回的顺序一致', async () => {
  const catalog = setup();
  for (const [sort, key] of [['duration', 'dur'], ['notes', 'notes']]) {
    const opts = { category: 'zh_pop', query: '周杰伦', sort };
    const { items } = await catalog.search({ ...opts, limit: 20 });
    assert.equal(items.length, 20);
    for (let i = 1; i < items.length; i++) assert.ok(items[i - 1][key] >= items[i][key]);
    const page = await catalog.search({ ...opts, offset: 10, limit: 10 });
    assert.deepEqual(page.items, items.slice(10));
  }
  const hit = await catalog.search({ category: 'zh_pop', query: '中国国歌', autoExpandAll: true });
  assert.equal(hit.effectiveCategory, 'all');
  assert.match(hit.items[0].title, /义勇军进行曲/);
  assert.match((await catalog.search({ query: 'ghsy' })).items[0].title, /光辉岁月/);
});

test('并发分享直链复用一个分类请求，同包曲目复用一次下载', async () => {
  const urls = [];
  const catalog = setup(url => {
    urls.push(url);
    return localFetch(url);
  });
  const [a, b] = await Promise.all(['zh0001', 'zh0002'].map(catalog.getTrackById));
  assert.match(a.title, /七里香/);
  assert.equal(a.packUrl, b.packUrl);
  await Promise.all([a, b].map(catalog.fetchMidiArrayBuffer));
  assert.deepEqual(urls, ['./catalog/manifest.json', './catalog/chunks/zh_pop.json', a.packUrl]);
});

test('404 不重试，暂时故障自动重试，失败不会锁住下次加载', async () => {
  let count = 0;
  const catalog = setup(url => {
    count++;
    if (count < 3) return new Response(null, { status: count === 1 ? 404 : 503 });
    return localFetch(url);
  });
  await assert.rejects(catalog.loadManifest(), /404/);
  assert.equal(count, 1);
  await catalog.loadManifest();
  assert.equal(count, 3);
});

test('带正确文件头的截断分片不会留在内存缓存中', async () => {
  let truncated = true;
  const catalog = setup(url => {
    if (url.endsWith('.zbin') && truncated) {
      truncated = false;
      return new Response('MThd0123456789');
    }
    return localFetch(url);
  });
  const track = await catalog.getTrackById('zh0001');
  await assert.rejects(catalog.fetchMidiArrayBuffer(track), /校验失败/);
  assert.equal((await catalog.fetchMidiArrayBuffer(track)).byteLength, track.len);
});
