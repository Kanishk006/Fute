// Opens (and closes) the single MongoDB connection used by the whole app.
//
// Mongoose keeps ONE shared connection pool per process. connectDB() remembers
// the in-flight/finished connection promise, so calling it several times
// (from server.js, from the seed script, from tests later) never opens extra
// connections — every caller just awaits the same promise.
import mongoose from 'mongoose';
import { env } from './env.js';

let connectionPromise = null;
let listenersAttached = false;

// Hide the username/password when printing a connection string in logs.
function redact(uri) {
  return uri.replace(/\/\/([^@/]+)@/, '//***:***@');
}

const onDisconnected = () => console.warn('MongoDB disconnected');
const onReconnected = () => console.log('MongoDB reconnected');
const onError = (err) => console.error('MongoDB error:', err.message);

function attachListeners() {
  if (listenersAttached) return;
  listenersAttached = true;
  mongoose.connection.on('disconnected', onDisconnected);
  mongoose.connection.on('reconnected', onReconnected);
  mongoose.connection.on('error', onError);
}

function detachListeners() {
  listenersAttached = false;
  mongoose.connection.off('disconnected', onDisconnected);
  mongoose.connection.off('reconnected', onReconnected);
  mongoose.connection.off('error', onError);
}

export async function connectDB() {
  // Already connected (1) or connecting (2): reuse it.
  if (connectionPromise) return connectionPromise;

  if (!env.mongodbUri) {
    throw new Error('MONGODB_URI is not set. Add your MongoDB Atlas connection string to server/.env');
  }
  const placeholder = env.mongodbUri.match(/<[^>]+>/);
  if (placeholder) {
    throw new Error(
      `MONGODB_URI still contains the placeholder ${placeholder[0]}. ` +
        'Replace it with the real value from MongoDB Atlas in server/.env',
    );
  }

  // Only allow query filters on fields that exist in the schema.
  mongoose.set('strictQuery', true);

  connectionPromise = mongoose
    .connect(env.mongodbUri, {
      // Fail after 10s instead of hanging for 30s when Atlas is unreachable
      // (wrong URI, IP not on the Atlas access list, no internet...).
      serverSelectionTimeoutMS: 10_000,
    })
    .then((m) => {
      const { host, name } = m.connection;
      console.log(`MongoDB connected: ${host}/${name}`);
      attachListeners(); // log later drops/reconnects (after the first success)
      return m.connection;
    })
    .catch((err) => {
      connectionPromise = null; // allow a later retry
      const wrapped = new Error(
        `Could not connect to MongoDB (${redact(env.mongodbUri)}): ${err.message}`,
      );
      wrapped.cause = err;
      throw wrapped;
    });

  return connectionPromise;
}

export async function disconnectDB() {
  if (!connectionPromise) return;
  connectionPromise = null;
  transactionSupport = null;
  detachListeners(); // an intentional close is not worth a warning
  await mongoose.disconnect();
  console.log('MongoDB connection closed');
}

// ---------- Transactions ----------
// Multi-document transactions need a replica set or a sharded cluster.
// MongoDB Atlas always provides one; a single local `mongod` does not.
// We ask the server once (the "hello" command) and remember the answer.
let transactionSupport = null;

export async function supportsTransactions() {
  if (transactionSupport !== null) return transactionSupport;
  try {
    const hello = await mongoose.connection.db.admin().command({ hello: 1 });
    transactionSupport = Boolean(hello.setName) || hello.msg === 'isdbgrid';
  } catch {
    transactionSupport = false;
  }
  return transactionSupport;
}
