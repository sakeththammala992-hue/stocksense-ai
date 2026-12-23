/**
 * Unified Model Adapter:
 * - When MongoDB is connected -> delegates 100% natively to the Mongoose Model.
 * - When running in JSON fallback mode -> executes against backend/data/db.json
 *   supporting populate(), sort(), limit(), skip(), select(), lean(), save(),
 *   and common Mongo query operators ($gte, $lte, $gt, $lt, $in, $nin, $ne, $or, $regex).
 */

const { isMongo, getCollection, setCollection, scheduleSave, genId } = require('./db');

const registry = {};

function deepClone(obj) {
  if (obj === undefined || obj === null) return obj;
  return JSON.parse(JSON.stringify(obj));
}

function getNested(obj, path) {
  if (!obj || !path) return undefined;
  return path.split('.').reduce((acc, part) => (acc == null ? undefined : acc[part]), obj);
}

function setNested(obj, path, value) {
  const parts = path.split('.');
  let curr = obj;
  for (let i = 0; i < parts.length - 1; i += 1) {
    if (!curr[parts[i]] || typeof curr[parts[i]] !== 'object') curr[parts[i]] = {};
    curr = curr[parts[i]];
  }
  curr[parts[parts.length - 1]] = value;
}

function compareVal(a, b) {
  if (a instanceof Date || (typeof a === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(a))) {
    const ta = new Date(a).getTime();
    const tb = new Date(b).getTime();
    if (!Number.isNaN(ta) && !Number.isNaN(tb)) return ta - tb;
  }
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a ?? '').localeCompare(String(b ?? ''));
}

function matchCondition(docVal, cond) {
  if (cond === null || cond === undefined) return docVal == null;
  if (cond instanceof RegExp) return cond.test(String(docVal ?? ''));
  if (typeof cond === 'object' && !Array.isArray(cond) && !(cond instanceof Date)) {
    const keys = Object.keys(cond);
    if (keys.length === 0) return true;
    return keys.every((op) => {
      const target = cond[op];
      switch (op) {
        case '$eq': return String(docVal) === String(target);
        case '$ne': return String(docVal) !== String(target);
        case '$gt': return compareVal(docVal, target) > 0;
        case '$gte': return compareVal(docVal, target) >= 0;
        case '$lt': return compareVal(docVal, target) < 0;
        case '$lte': return compareVal(docVal, target) <= 0;
        case '$in': {
          const list = Array.isArray(target) ? target.map(String) : [];
          return Array.isArray(docVal)
            ? docVal.some((v) => list.includes(String(v)))
            : list.includes(String(docVal));
        }
        case '$nin': {
          const list = Array.isArray(target) ? target.map(String) : [];
          return !list.includes(String(docVal));
        }
        case '$regex': {
          const flags = cond.$options || '';
          const rx = target instanceof RegExp ? target : new RegExp(target, flags);
          return rx.test(String(docVal ?? ''));
        }
        case '$options':
          return true;
        case '$exists':
          return target ? docVal !== undefined : docVal === undefined;
        default:
          return true;
      }
    });
  }
  if (docVal instanceof Date || cond instanceof Date) {
    return new Date(docVal).getTime() === new Date(cond).getTime();
  }
  return String(docVal) === String(cond);
}

function matchesFilter(doc, filter = {}) {
  if (!filter || Object.keys(filter).length === 0) return true;
  return Object.entries(filter).every(([key, val]) => {
    if (key === '$or') {
      return Array.isArray(val) && val.some((sub) => matchesFilter(doc, sub));
    }
    if (key === '$and') {
      return Array.isArray(val) && val.every((sub) => matchesFilter(doc, sub));
    }
    return matchCondition(getNested(doc, key), val);
  });
}

function applySelect(doc, selectStr) {
  if (!selectStr) return doc;
  const tokens = String(selectStr).trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return doc;
  const excludeMode = tokens.every((t) => t.startsWith('-'));
  if (excludeMode) {
    const out = { ...doc };
    tokens.forEach((t) => {
      delete out[t.slice(1)];
    });
    return out;
  }
  const out = { _id: doc._id };
  tokens.forEach((t) => {
    if (t.startsWith('+')) {
      const k = t.slice(1);
      if (doc[k] !== undefined) out[k] = doc[k];
    } else if (doc[t] !== undefined) {
      out[t] = doc[t];
    }
  });
  return out;
}

function resolveRefName(schema, fieldPath) {
  const pathObj = schema.path(fieldPath);
  if (!pathObj) return null;
  if (pathObj.options && pathObj.options.ref) return pathObj.options.ref;
  if (pathObj.caster && pathObj.caster.options && pathObj.caster.options.ref) {
    return pathObj.caster.options.ref;
  }
  return null;
}

function applyPopulateOne(doc, schema, popSpec) {
  const pathName = typeof popSpec === 'string' ? popSpec : popSpec.path;
  const select = typeof popSpec === 'object' ? popSpec.select : undefined;
  if (!pathName) return doc;

  // Handle nested array paths like "items.product"
  if (pathName.includes('.')) {
    const [arrKey, subKey] = pathName.split('.');
    const refName = resolveRefName(schema, pathName);
    const refEntry = refName && registry[refName.toLowerCase()];
    if (refEntry && Array.isArray(doc[arrKey])) {
      const refDocs = getCollection(refEntry.collection);
      doc[arrKey] = doc[arrKey].map((item) => {
        const refId = item[subKey];
        if (!refId) return item;
        const found = refDocs.find((r) => String(r._id) === String(refId));
        if (!found) return item;
        const cloned = applySelect(deepClone(found), select);
        return { ...item, [subKey]: cloned };
      });
    }
    return doc;
  }

  const refName = resolveRefName(schema, pathName);
  const refEntry = refName && registry[refName.toLowerCase()];
  if (!refEntry) return doc;
  const refDocs = getCollection(refEntry.collection);
  const val = doc[pathName];
  if (Array.isArray(val)) {
    doc[pathName] = val
      .map((id) => {
        const found = refDocs.find((r) => String(r._id) === String(id));
        return found ? applySelect(deepClone(found), select) : null;
      })
      .filter(Boolean);
  } else if (val !== null && val !== undefined) {
    const found = refDocs.find((r) => String(r._id) === String(val));
    doc[pathName] = found ? applySelect(deepClone(found), select) : null;
  }
  return doc;
}

function applyDefaults(schema, input) {
  const out = deepClone(input);
  const now = new Date().toISOString();
  if (!out._id) out._id = genId();
  if (schema.options.timestamps) {
    if (!out.createdAt) out.createdAt = now;
    out.updatedAt = now;
  }

  // Apply top-level schema defaults
  Object.entries(schema.paths).forEach(([key, schemaType]) => {
    if (key === '_id' || key === '__v' || key.includes('.')) return;
    if (out[key] === undefined && schemaType.defaultValue !== undefined) {
      out[key] =
        typeof schemaType.defaultValue === 'function'
          ? schemaType.defaultValue()
          : deepClone(schemaType.defaultValue);
    }
    // Convert Date objects to ISO strings consistently
    if (out[key] instanceof Date) out[key] = out[key].toISOString();
    // Convert Mongoose ObjectId-like objects to strings
    if (out[key] && typeof out[key] === 'object' && typeof out[key].toHexString === 'function') {
      out[key] = out[key].toString();
    }
  });

  // Normalize sub-array defaults
  if (Array.isArray(out.items)) {
    out.items = out.items.map((it) => {
      const copy = { ...it };
      if (copy.product && typeof copy.product === 'object' && copy.product._id) {
        copy.product = String(copy.product._id);
      }
      return copy;
    });
  }

  return out;
}

function wrapDoc(collectionName, schema, rawObj) {
  if (!rawObj) return null;
  const doc = deepClone(rawObj);
  doc.id = doc._id;

  Object.defineProperty(doc, 'save', {
    enumerable: false,
    value: async function save() {
      const coll = getCollection(collectionName);
      const idx = coll.findIndex((x) => String(x._id) === String(this._id));
      const clean = {};
      Object.keys(this).forEach((k) => {
        if (k === 'id' || typeof this[k] === 'function') return;
        clean[k] = this[k];
      });
      if (schema.options.timestamps) clean.updatedAt = new Date().toISOString();
      if (idx >= 0) {
        coll[idx] = deepClone(clean);
      } else {
        coll.push(deepClone(clean));
      }
      scheduleSave();
      return this;
    },
  });

  Object.defineProperty(doc, 'toObject', {
    enumerable: false,
    value: function toObject() {
      const out = deepClone(this);
      delete out.id;
      return out;
    },
  });

  Object.defineProperty(doc, 'toJSON', {
    enumerable: false,
    value: function toJSON() {
      const out = deepClone(this);
      delete out.id;
      return out;
    },
  });

  Object.defineProperty(doc, 'deleteOne', {
    enumerable: false,
    value: async function deleteOne() {
      const coll = getCollection(collectionName);
      setCollection(
        collectionName,
        coll.filter((x) => String(x._id) !== String(this._id))
      );
      return { deletedCount: 1 };
    },
  });

  return doc;
}

class JsonQuery {
  constructor(collectionName, schema, filter, single = false) {
    this.collectionName = collectionName;
    this.schema = schema;
    this.filter = filter || {};
    this.single = single;
    this._sort = null;
    this._limit = null;
    this._skip = 0;
    this._select = null;
    this._populates = [];
    this._lean = false;
  }

  sort(spec) {
    this._sort = spec;
    return this;
  }
  limit(n) {
    this._limit = Number(n);
    return this;
  }
  skip(n) {
    this._skip = Number(n);
    return this;
  }
  select(str) {
    this._select = str;
    return this;
  }
  populate(path, select) {
    if (typeof path === 'object') this._populates.push(path);
    else this._populates.push({ path, select });
    return this;
  }
  lean() {
    this._lean = true;
    return this;
  }

  _execute() {
    let rows = getCollection(this.collectionName)
      .filter((d) => matchesFilter(d, this.filter))
      .map(deepClone);

    if (this._sort) {
      let sortEntries = [];
      if (typeof this._sort === 'string') {
        sortEntries = this._sort
          .trim()
          .split(/\s+/)
          .filter(Boolean)
          .map((t) => (t.startsWith('-') ? [t.slice(1), -1] : [t, 1]));
      } else if (typeof this._sort === 'object') {
        sortEntries = Object.entries(this._sort).map(([k, v]) => [k, v === 'desc' || v === -1 ? -1 : 1]);
      }
      if (sortEntries.length > 0) {
        rows.sort((a, b) => {
          for (const [field, dir] of sortEntries) {
            const cmp = compareVal(getNested(a, field), getNested(b, field));
            if (cmp !== 0) return cmp * dir;
          }
          return 0;
        });
      }
    }

    if (this._skip > 0) rows = rows.slice(this._skip);
    if (this._limit !== null && this._limit >= 0) rows = rows.slice(0, this._limit);

    rows = rows.map((d) => {
      let item = d;
      if (this._populates.length > 0) {
        this._populates.forEach((p) => {
          item = applyPopulateOne(item, this.schema, p);
        });
      }
      if (this._select) item = applySelect(item, this._select);
      return this._lean ? item : wrapDoc(this.collectionName, this.schema, item);
    });

    return this.single ? rows[0] || null : rows;
  }

  then(resolve, reject) {
    try {
      return Promise.resolve(this._execute()).then(resolve, reject);
    } catch (err) {
      return Promise.reject(err).then(resolve, reject);
    }
  }
}

function applyUpdate(doc, update, schema) {
  const next = deepClone(doc);
  if (!update || typeof update !== 'object') return next;
  let hasOp = false;
  Object.keys(update).forEach((k) => {
    if (k.startsWith('$')) hasOp = true;
  });

  if (!hasOp) {
    Object.entries(update).forEach(([k, v]) => {
      if (k !== '_id') setNested(next, k, v);
    });
  } else {
    if (update.$set) {
      Object.entries(update.$set).forEach(([k, v]) => setNested(next, k, v));
    }
    if (update.$unset) {
      Object.keys(update.$unset).forEach((k) => delete next[k]);
    }
    if (update.$inc) {
      Object.entries(update.$inc).forEach(([k, v]) => {
        const curr = Number(getNested(next, k) || 0);
        setNested(next, k, curr + Number(v));
      });
    }
    if (update.$push) {
      Object.entries(update.$push).forEach(([k, v]) => {
        const arr = Array.isArray(getNested(next, k)) ? [...getNested(next, k)] : [];
        arr.push(deepClone(v));
        setNested(next, k, arr);
      });
    }
  }
  if (schema.options.timestamps) next.updatedAt = new Date().toISOString();
  return next;
}

function createModel(mongooseModel) {
  const modelName = mongooseModel.modelName;
  const collectionName = mongooseModel.collection.name.toLowerCase();
  const schema = mongooseModel.schema;
  registry[modelName.toLowerCase()] = { model: mongooseModel, collection: collectionName, schema };

  return {
    modelName,
    schema,
    mongooseModel,

    find(filter = {}) {
      if (isMongo()) return mongooseModel.find(filter);
      return new JsonQuery(collectionName, schema, filter, false);
    },

    findOne(filter = {}) {
      if (isMongo()) return mongooseModel.findOne(filter);
      return new JsonQuery(collectionName, schema, filter, true);
    },

    findById(id) {
      if (isMongo()) return mongooseModel.findById(id);
      if (!id) return new JsonQuery(collectionName, schema, { _id: '__never__' }, true);
      return new JsonQuery(collectionName, schema, { _id: String(id) }, true);
    },

    async create(data) {
      if (isMongo()) return mongooseModel.create(data);
      if (Array.isArray(data)) return this.insertMany(data);
      const doc = applyDefaults(schema, data);
      const coll = getCollection(collectionName);
      coll.push(doc);
      scheduleSave();
      return wrapDoc(collectionName, schema, doc);
    },

    async insertMany(docs) {
      if (isMongo()) return mongooseModel.insertMany(docs);
      const created = docs.map((d) => applyDefaults(schema, d));
      const coll = getCollection(collectionName);
      coll.push(...created);
      scheduleSave();
      return created.map((d) => wrapDoc(collectionName, schema, d));
    },

    findByIdAndUpdate(id, update, options = {}) {
      if (isMongo()) return mongooseModel.findByIdAndUpdate(id, update, options);
      const coll = getCollection(collectionName);
      const idx = coll.findIndex((x) => String(x._id) === String(id));
      if (idx < 0) return new JsonQuery(collectionName, schema, { _id: '__never__' }, true);
      const before = deepClone(coll[idx]);
      const after = applyUpdate(coll[idx], update, schema);
      coll[idx] = after;
      scheduleSave();
      const targetDoc = options.new === false ? before : after;
      const q = {
        _populates: [],
        _lean: false,
        populate(path, select) {
          this._populates.push(typeof path === 'object' ? path : { path, select });
          return this;
        },
        lean() {
          this._lean = true;
          return this;
        },
        then(resolve, reject) {
          let item = deepClone(targetDoc);
          this._populates.forEach((p) => {
            item = applyPopulateOne(item, schema, p);
          });
          const res = this._lean ? item : wrapDoc(collectionName, schema, item);
          return Promise.resolve(res).then(resolve, reject);
        },
      };
      return q;
    },

    async findOneAndUpdate(filter, update, options = {}) {
      if (isMongo()) return mongooseModel.findOneAndUpdate(filter, update, options);
      const coll = getCollection(collectionName);
      const idx = coll.findIndex((x) => matchesFilter(x, filter));
      if (idx < 0) {
        if (options.upsert) {
          const base = { ...filter, ...(update.$set || {}), ...(update.$setOnInsert || {}) };
          return this.create(base);
        }
        return null;
      }
      const after = applyUpdate(coll[idx], update, schema);
      coll[idx] = after;
      scheduleSave();
      return wrapDoc(collectionName, schema, after);
    },

    async findByIdAndDelete(id) {
      if (isMongo()) return mongooseModel.findByIdAndDelete(id);
      const coll = getCollection(collectionName);
      const idx = coll.findIndex((x) => String(x._id) === String(id));
      if (idx < 0) return null;
      const removed = coll.splice(idx, 1)[0];
      scheduleSave();
      return wrapDoc(collectionName, schema, removed);
    },

    async updateMany(filter, update) {
      if (isMongo()) return mongooseModel.updateMany(filter, update);
      const coll = getCollection(collectionName);
      let modifiedCount = 0;
      coll.forEach((doc, idx) => {
        if (matchesFilter(doc, filter)) {
          coll[idx] = applyUpdate(doc, update, schema);
          modifiedCount += 1;
        }
      });
      if (modifiedCount > 0) scheduleSave();
      return { modifiedCount };
    },

    async deleteMany(filter = {}) {
      if (isMongo()) return mongooseModel.deleteMany(filter);
      const coll = getCollection(collectionName);
      const kept = coll.filter((doc) => !matchesFilter(doc, filter));
      const deletedCount = coll.length - kept.length;
      setCollection(collectionName, kept);
      return { deletedCount };
    },

    async countDocuments(filter = {}) {
      if (isMongo()) return mongooseModel.countDocuments(filter);
      return getCollection(collectionName).filter((doc) => matchesFilter(doc, filter)).length;
    },
  };
}

module.exports = { createModel };
