// Inside the frame that shows an artifact on the website, before try-frame.js: a stand-in for the browser's database
// (IndexedDB), which a frame without an address of its own hasn't. Kept in memory, so it's gone when the frame is.
// One transaction at a time for each database; an index is worked out from its store each time it's asked.
"use strict";

(() => {
  if (self.origin !== "null" || parent === self || !self.indexedDB) return;
  const real = self.indexedDB;
  const cmp = (a, b) => real.cmp(a, b); // (comparing keys, and IDBKeyRange, work without an address)
  const fail = (name, message) => new DOMException(message ?? name, name);
  const { port1, port2 } = new MessageChannel();
  const ticks = [];
  port1.onmessage = () => ticks.shift()();
  /** The next task: what a page's promises go on with comes before it. */
  const tick = () => new Promise((ok) => (ticks.push(ok), port2.postMessage(0)));

  class Base extends EventTarget {}
  const handlers = (C, ...types) => {
    for (const type of types) {
      const set = Symbol(type);
      Object.defineProperty(C.prototype, `on${type}`, {
        configurable: true,
        get() {
          return this[set]?.f ?? null;
        },
        set(f) {
          if (!this[set]) {
            this[set] = {};
            this.addEventListener(type, (e) => this[set].f?.call(this, e));
          }
          this[set].f = typeof f === "function" ? f : null;
        },
      });
    }
  };
  const names = (list) => {
    const l = [...list].toSorted(cmp);
    return Object.assign(l, { contains: (n) => l.includes(String(n)), item: (i) => l[i] ?? null });
  };

  // --- keys
  const keyed = (key) => {
    try {
      cmp(key, key);
      return true;
    } catch {
      return false;
    }
  };
  const checked = (key) => {
    if (!keyed(key)) throw fail("DataError", "The key isn't valid");
    return key;
  };
  const at = (value, path) => {
    if (Array.isArray(path)) {
      const all = path.map((p) => at(value, p));
      return all.includes(undefined) ? undefined : all;
    }
    return path === "" ? value : path.split(".").reduce((v, p) => v?.[p], value);
  };
  const within = (query) => {
    if (query === undefined || query === null) return () => true;
    if (query instanceof IDBKeyRange) return (k) => query.includes(k);
    checked(query);
    return (k) => cmp(k, query) === 0;
  };
  /** Where [key] is among [rows], or where it goes. */
  const find = (rows, key) => {
    let from = 0;
    let to = rows.length;
    while (from < to) {
      const mid = (from + to) >> 1;
      const c = cmp(rows[mid].key, key);
      if (c === 0) return { i: mid, there: true };
      if (c < 0) from = mid + 1;
      else to = mid;
    }
    return { i: from, there: false };
  };
  const indexed = (rows, index) => {
    const out = [];
    for (const row of rows) {
      const k = at(row.value, index.keyPath);
      const keys = index.multiEntry && Array.isArray(k) ? k.filter(keyed) : keyed(k) ? [k] : [];
      const seen = [];
      for (const key of keys) {
        if (seen.some((s) => cmp(s, key) === 0)) continue;
        seen.push(key);
        out.push({ key, primaryKey: row.key, value: row.value });
      }
    }
    return out.sort((a, b) => cmp(a.key, b.key) || cmp(a.primaryKey, b.primaryKey));
  };

  class Request extends Base {
    #state = "pending";
    #result;
    error = null;
    source = null;
    transaction = null;
    get readyState() {
      return this.#state;
    }
    get result() {
      if (this.#state === "pending") throw fail("InvalidStateError", "The request isn't done");
      return this.#result;
    }
    /** Its answer, told to the page; false when an error was left unanswered. */
    _end(
      type,
      result,
      error,
      event = new Event(type, { bubbles: type === "error", cancelable: type === "error" }),
    ) {
      this.#state = "done";
      this.#result = result;
      this.error = error ?? null;
      return this.dispatchEvent(event);
    }
    _again() {
      this.#state = "pending";
    }
  }
  handlers(Request, "success", "error");
  class OpenRequest extends Request {}
  handlers(OpenRequest, "upgradeneeded", "blocked");

  class Transaction extends Base {
    #jobs = [];
    #over = false;
    #before = null;
    error = null;
    durability = "default";
    constructor(db, scope, mode) {
      super();
      Object.assign(this, { db, mode, _scope: scope });
    }
    get objectStoreNames() {
      return names(this._scope ?? this.db._data.stores.keys());
    }
    objectStore(name) {
      if (this.#over) throw fail("InvalidStateError", "The transaction is over");
      if (!this.objectStoreNames.contains(name) || !this.db._data.stores.has(name))
        throw fail("NotFoundError", `No store named ${name} here`);
      return new Store(this, name);
    }
    /** Does [work] when its turn comes, for [request]. */
    _ask(source, work, request = new Request()) {
      if (this.#over) throw fail("TransactionInactiveError", "The transaction is over");
      request.source = source;
      request.transaction = this;
      this.#jobs.push({ work, request });
      return request;
    }
    _writes() {
      if (this.mode === "readonly") throw fail("ReadOnlyError", "The transaction only reads");
    }
    commit() {}
    abort() {
      if (this.#over) throw fail("InvalidStateError", "The transaction is over");
      this.#stop(null);
    }
    #stop(error) {
      this.#over = true;
      this.error = error;
      if (this.#before) Object.assign(this.db._data, this.#before);
      for (const { request } of this.#jobs.splice(0))
        request._end("error", undefined, fail("AbortError", "The transaction was given up"));
      this.dispatchEvent(new Event("abort", { bubbles: true }));
      this.db.dispatchEvent(new Event("abort"));
    }
    /** Runs what's asked of it until nothing more is; whether it went through. */
    async _run(first) {
      const data = this.db._data;
      if (!this.#over && this.mode !== "readonly")
        this.#before = {
          version: data.version,
          stores: new Map(
            [...data.stores].map(([n, s]) => [
              n,
              { ...s, rows: s.rows.slice(), indexes: new Map(s.indexes) },
            ]),
          ),
        };
      first?.();
      for (;;) {
        await tick();
        if (this.#over) return false;
        const job = this.#jobs.shift();
        if (!job) break;
        let result;
        let error = null;
        try {
          result = job.work();
        } catch (e) {
          error = e;
        }
        const answered = job.request._end(error ? "error" : "success", result, error);
        if (error && answered && !this.#over) {
          // (a listener on the transaction or the database may answer for it)
          const up = () => new Event("error", { bubbles: true, cancelable: true });
          if (this.dispatchEvent(up()) && this.db.dispatchEvent(up())) this.#stop(error);
        }
      }
      this.#over = true;
      this.dispatchEvent(new Event("complete"));
      return true;
    }
  }
  handlers(Transaction, "complete", "abort", "error");

  /** What a store and an index both answer. */
  class Source {
    _ask(work) {
      return this._tx._ask(this, work);
    }
    #pick(query, count) {
      const ok = within(query);
      return () => {
        const l = this._entries().filter((e) => ok(e.key));
        return count ? l.slice(0, count) : l;
      };
    }
    get(query) {
      const pick = this.#pick(checkedQuery(query));
      return this._ask(() => structuredClone(pick()[0]?.value));
    }
    getKey(query) {
      const pick = this.#pick(checkedQuery(query));
      return this._ask(() => pick()[0]?.primaryKey);
    }
    getAll(query, count) {
      const pick = this.#pick(query, count);
      return this._ask(() => pick().map((e) => structuredClone(e.value)));
    }
    getAllKeys(query, count) {
      const pick = this.#pick(query, count);
      return this._ask(() => pick().map((e) => e.primaryKey));
    }
    count(query) {
      const pick = this.#pick(query);
      return this._ask(() => pick().length);
    }
    openCursor(query, direction = "next") {
      return this.#walk(query, direction, CursorWithValue);
    }
    openKeyCursor(query, direction = "next") {
      return this.#walk(query, direction, Cursor);
    }
    #walk(query, direction, C) {
      const pick = this.#pick(query);
      const cursor = new C();
      Object.assign(cursor, { source: this, direction, _pick: pick });
      cursor.request = this._ask(() => cursor._to());
      return cursor.request;
    }
  }
  const checkedQuery = (query) => (query instanceof IDBKeyRange ? query : checked(query));

  class Store extends Source {
    constructor(tx, name) {
      super();
      Object.assign(this, { _tx: tx, transaction: tx, name });
    }
    get _data() {
      const s = this._tx.db._data.stores.get(this.name);
      if (!s) throw fail("InvalidStateError", "The store is gone");
      return s;
    }
    get keyPath() {
      return this._data.keyPath;
    }
    get autoIncrement() {
      return this._data.auto;
    }
    get indexNames() {
      return names(this._data.indexes.keys());
    }
    _entries() {
      return this._data.rows.map((r) => ({ key: r.key, primaryKey: r.key, value: r.value }));
    }
    put(value, key) {
      return this.#write(value, key, true);
    }
    add(value, key) {
      return this.#write(value, key, false);
    }
    #write(given, outside, over) {
      this._tx._writes();
      const { keyPath, auto } = this._data;
      const value = structuredClone(given);
      if (keyPath !== null && outside !== undefined)
        throw fail("DataError", "This store takes keys from its values");
      let key = keyPath === null ? outside : at(value, keyPath);
      if (key !== undefined || !auto) key = checked(structuredClone(key));
      return this._ask(() => {
        const s = this._data;
        if (key === undefined) {
          key = s.next;
          if (keyPath !== null) {
            const steps = keyPath.split(".");
            const last = steps.pop();
            steps.reduce((v, p) => (v[p] ??= {}), value)[last] = key;
          }
        }
        const { i, there } = find(s.rows, key);
        if (there && !over) throw fail("ConstraintError", "The key is there already");
        const others = there ? s.rows.toSpliced(i, 1) : s.rows;
        for (const index of s.indexes.values())
          if (index.unique) {
            const mine = indexed([{ key, value }], index);
            if (indexed(others, index).some((e) => mine.some((m) => cmp(m.key, e.key) === 0)))
              throw fail("ConstraintError", `The index ${index.name} has this value already`);
          }
        s.rows.splice(i, there ? 1 : 0, { key, value });
        if (s.auto && typeof key === "number" && key >= s.next) s.next = Math.floor(key) + 1;
        return key;
      });
    }
    delete(query) {
      this._tx._writes();
      const ok = within(checkedQuery(query));
      return this._ask(() => void (this._data.rows = this._data.rows.filter((r) => !ok(r.key))));
    }
    clear() {
      this._tx._writes();
      return this._ask(() => void (this._data.rows = []));
    }
    createIndex(name, keyPath, o = {}) {
      this.#upgrading();
      if (this._data.indexes.has(name)) throw fail("ConstraintError", `There is an index ${name} already`);
      this._data.indexes.set(name, { name, keyPath, unique: !!o?.unique, multiEntry: !!o?.multiEntry });
      return new Index(this, name);
    }
    deleteIndex(name) {
      this.#upgrading();
      if (!this._data.indexes.delete(name)) throw fail("NotFoundError", `No index named ${name}`);
    }
    index(name) {
      if (!this._data.indexes.has(name)) throw fail("NotFoundError", `No index named ${name}`);
      return new Index(this, name);
    }
    #upgrading() {
      if (this._tx.mode !== "versionchange")
        throw fail("InvalidStateError", "Only while the version changes");
    }
  }

  class Index extends Source {
    constructor(store, name) {
      super();
      Object.assign(this, { _tx: store._tx, objectStore: store, name });
      const { keyPath, unique, multiEntry } = store._data.indexes.get(name);
      Object.assign(this, { keyPath, unique, multiEntry });
    }
    _entries() {
      return indexed(this.objectStore._data.rows, this);
    }
  }

  class Cursor {
    #here = null;
    get key() {
      return this.#here?.key;
    }
    get primaryKey() {
      return this.#here?.primaryKey;
    }
    get _value() {
      return this.#here?.value;
    }
    /** Goes to the next one ([steps] further; from [key], and [primary]), and is it; null at the end. */
    _to(steps = 1, key, primary) {
      const back = this.direction.startsWith("prev") ? -1 : 1;
      const once = this.direction.endsWith("unique");
      let list = this._pick();
      if (once) list = list.filter((e, i) => !i || cmp(e.key, list[i - 1].key) !== 0);
      if (back < 0) list.reverse();
      const from = this.#here;
      if (from)
        list = list.filter(
          (e) => back * (cmp(e.key, from.key) || (once ? 0 : cmp(e.primaryKey, from.primaryKey))) > 0,
        );
      if (key !== undefined)
        list = list.filter((e) => {
          const c = cmp(e.key, key) * back;
          return c > 0 || (c === 0 && (primary === undefined || cmp(e.primaryKey, primary) * back >= 0));
        });
      const to = list[steps - 1];
      if (!to) return null;
      this.#here = to;
      this._fresh?.();
      return this;
    }
    #next(...to) {
      this.request._again();
      this.source._tx._ask(this.source, () => this._to(...to), this.request);
    }
    advance(n) {
      if (!(n > 0)) throw new TypeError("Not a count");
      this.#next(n);
    }
    continue(key) {
      this.#next(1, key === undefined ? undefined : checked(key));
    }
    continuePrimaryKey(key, primary) {
      this.#next(1, checked(key), checked(primary));
    }
    get #store() {
      return this.source instanceof Index ? this.source.objectStore : this.source;
    }
    update(value) {
      const s = this.#store;
      return s.keyPath === null ? s.put(value, this.primaryKey) : s.put(value);
    }
    delete() {
      return this.#store.delete(this.primaryKey);
    }
  }
  class CursorWithValue extends Cursor {
    _fresh() {
      this.value = structuredClone(this._value);
    }
  }

  class Database extends Base {
    #closed = false;
    constructor(name, data) {
      super();
      Object.assign(this, { name, _data: data, version: data.version });
    }
    get objectStoreNames() {
      return names(this._data.stores.keys());
    }
    createObjectStore(name, o = {}) {
      if (!this._upgrade) throw fail("InvalidStateError", "Only while the version changes");
      if (this._data.stores.has(name)) throw fail("ConstraintError", `There is a store ${name} already`);
      const keyPath = o?.keyPath ?? null;
      this._data.stores.set(name, {
        keyPath,
        auto: !!o?.autoIncrement,
        next: 1,
        rows: [],
        indexes: new Map(),
      });
      return new Store(this._upgrade, name);
    }
    deleteObjectStore(name) {
      if (!this._upgrade) throw fail("InvalidStateError", "Only while the version changes");
      if (!this._data.stores.delete(name)) throw fail("NotFoundError", `No store named ${name}`);
    }
    transaction(scope, mode = "readonly") {
      if (this.#closed || this._upgrade)
        throw fail("InvalidStateError", "The database is closed, or changing");
      const all = [...new Set(typeof scope === "string" ? [scope] : [...scope].map(String))];
      if (!all.length) throw fail("InvalidAccessError", "No stores named");
      for (const n of all) if (!this._data.stores.has(n)) throw fail("NotFoundError", `No store named ${n}`);
      if (mode !== "readonly" && mode !== "readwrite") throw new TypeError(`Not a mode: ${mode}`);
      const tx = new Transaction(this, all, mode);
      turn(this._data, () => tx._run());
      return tx;
    }
    close() {
      this.#closed = true;
      this._data.open.delete(this);
    }
  }
  handlers(Database, "abort", "close", "error", "versionchange");

  // --- the databases
  const all = new Map();
  const data = (name) => {
    if (!all.has(name))
      all.set(name, { version: 0, stores: new Map(), open: new Set(), turns: Promise.resolve() });
    return all.get(name);
  };
  const turn = (d, work) => (d.turns = d.turns.then(work).catch((e) => console.error(e)));
  const versionEvent = (type, oldVersion, newVersion) =>
    new IDBVersionChangeEvent(type, { oldVersion, newVersion });
  const leave = (d, to) => {
    for (const db of d.open) db.dispatchEvent(versionEvent("versionchange", d.version, to));
    for (const db of d.open) db.close();
  };

  class Factory {
    open(name, version) {
      if (version !== undefined && !(Math.floor(version) >= 1)) throw new TypeError("Not a version");
      const request = new OpenRequest();
      const d = data(String(name));
      turn(d, async () => {
        await tick();
        const old = d.version;
        const to = version === undefined ? old || 1 : Math.floor(version);
        if (to < old)
          return void request._end(
            "error",
            undefined,
            fail("VersionError", `The database is at version ${old}`),
          );
        if (to > old) {
          leave(d, to);
          d.version = to;
        }
        const db = new Database(String(name), d);
        d.open.add(db);
        if (to > old) {
          const tx = new Transaction(db, null, "versionchange");
          db._upgrade = request.transaction = tx;
          d.version = old; // (what giving it up goes back to)
          const done = await tx._run(() => {
            d.version = to;
            request._end("upgradeneeded", db, null, versionEvent("upgradeneeded", old, to));
          });
          db._upgrade = request.transaction = null;
          if (!done) {
            db.close();
            return void request._end("error", undefined, fail("AbortError", "The change was given up"));
          }
        }
        request._end("success", db);
      });
      return request;
    }
    deleteDatabase(name) {
      const request = new OpenRequest();
      const d = data(String(name));
      turn(d, async () => {
        await tick();
        const old = d.version;
        leave(d, null);
        Object.assign(d, { version: 0, stores: new Map() });
        request._end("success", undefined, null, versionEvent("success", old, null));
      });
      return request;
    }
    async databases() {
      return [...all].filter(([, d]) => d.version).map(([name, d]) => ({ name, version: d.version }));
    }
    cmp(a, b) {
      return cmp(a, b);
    }
  }

  const put = (name, value) =>
    Object.defineProperty(self, name, { value, configurable: true, writable: true });
  put("indexedDB", new Factory());
  // libraries tell what they were given by its class
  put("IDBFactory", Factory);
  put("IDBRequest", Request);
  put("IDBOpenDBRequest", OpenRequest);
  put("IDBDatabase", Database);
  put("IDBTransaction", Transaction);
  put("IDBObjectStore", Store);
  put("IDBIndex", Index);
  put("IDBCursor", Cursor);
  put("IDBCursorWithValue", CursorWithValue);
})();
