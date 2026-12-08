import { MongoClient } from 'mongodb';
import { getMongoUri, getMongoDbName, isProductionRuntime, logServerEvent } from './config.js';

let cachedPromise = globalThis._agriMongoPromise || null;
let cachedUri = globalThis._agriMongoUri || '';
let lastMongoError = null;
let indexesEnsured = false;

export async function getDb() {
	const uri = getMongoUri();
	if (!uri) {
		if (isProductionRuntime()) {
			throw new Error('MONGODB_URI environment variable is required in production.');
		}
		return null;
	}

	if (isProductionRuntime() && /^mongodb(\+srv)?:\/\/(127\.0\.0\.1|localhost)/i.test(uri)) {
		throw new Error('Local MongoDB URIs (127.0.0.1/localhost) are forbidden in production.');
	}

	if (!cachedPromise || cachedUri !== uri) {
		const client = new MongoClient(uri, {
			serverSelectionTimeoutMS: 10000,
			connectTimeoutMS: 10000,
			maxPoolSize: 10,
			minPoolSize: 0
		});
		cachedUri = uri;
		cachedPromise = client
			.connect()
			.then(async (connectedClient) => {
				lastMongoError = null;
				const db = connectedClient.db(getMongoDbName());
				if (!indexesEnsured) {
					indexesEnsured = true;
					await ensureIndexes(db).catch((err) => {
						logServerEvent('warn', 'mongodb', 'Failed to create indexes', { error: err.message });
					});
				}
				return connectedClient;
			})
			.catch((err) => {
				lastMongoError = err.message;
				cachedPromise = null;
				logServerEvent('warn', 'mongodb', 'MongoDB connection failed, falling back if available', {
					error: err.message
				});
				throw err;
			});
		globalThis._agriMongoPromise = cachedPromise;
		globalThis._agriMongoUri = cachedUri;
	}

	const client = await cachedPromise;
	return client.db(getMongoDbName());
}

async function ensureIndexes(db) {
	await Promise.all([
		db.collection('sensor_readings').createIndex({ dataSource: 1, timestamp: -1 }),
		db.collection('sensor_readings').createIndex({ deviceId: 1, timestamp: -1 }),
		db.collection('sensor_readings').createIndex({ deviceId: 1, dataSource: 1, timestamp: -1 }),
		db.collection('readings').createIndex({ timestamp: -1 }),
		db.collection('devices').createIndex({ deviceId: 1 }, { unique: true }),
		db.collection('plots').createIndex({ plotId: 1 }, { unique: true }),
		db.collection('sensors').createIndex({ sensorId: 1 }, { unique: true }),
		db.collection('irrigation_events').createIndex({ dataSource: 1, startTime: -1 }),
		db.collection('ai_advisories').createIndex({ dataSource: 1, createdAt: -1 }),
		db.collection('alerts').createIndex({ dataSource: 1, createdAt: -1 }),
		db.collection('ml_models').createIndex({ trainedAt: -1 })
	]);
}

export async function getMongoHealth() {
	const uri = getMongoUri();
	if (!uri) {
		return { configured: false, connected: false, error: 'MONGODB_URI not set' };
	}
	try {
		const db = await getDb();
		if (!db) {
			return { configured: false, connected: false, error: 'MONGODB_URI not set' };
		}
		await db.command({ ping: 1 });
		return { configured: true, connected: true, dbName: getMongoDbName(), error: null };
	} catch (err) {
		return { configured: true, connected: false, error: err.message || lastMongoError };
	}
}
