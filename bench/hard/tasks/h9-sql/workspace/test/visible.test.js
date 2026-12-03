import test from 'node:test';
import assert from 'node:assert/strict';
import { query } from '../src/sql.js';

const T = { t: { columns: ['id', 'a', 's'], rows: [[1, 10, 'x'], [2, null, 'y'], [3, 7, 'x']] } };
test('select/where/order', () => assert.deepEqual(query(T, 'SELECT id, a FROM t WHERE a > 5 ORDER BY a DESC'), [[1, 10], [3, 7]]));
test('divisão inteira', () => assert.deepEqual(query(T, 'SELECT 7/2, 7/2.0 FROM t LIMIT 1'), [[3, 3.5]]));
test('group by', () => assert.deepEqual(query(T, 'SELECT s, COUNT(*) FROM t GROUP BY s ORDER BY s'), [['x', 2], ['y', 1]]));
