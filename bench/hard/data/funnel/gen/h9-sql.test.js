import test from 'node:test';
import assert from 'node:assert/strict';
import { query } from '../src/sql.js';

const T = { t: { columns: ['id', 'a', 's'], rows: [[1, 10, 'x'], [2, null, 'y'], [3, 7, 'x']] } };
const T2 = { t1: { columns: ['id', 'val'], rows: [[1, 'a'], [2, 'b'], [3, null]] }, t2: { columns: ['id', 'val'], rows: [[1, 'x'], [2, 'y']] } };
const T3 = { nums: { columns: ['n'], rows: [[1], [2], [3], [4], [5]] } };

test('select all columns', () => assert.deepEqual(query(T, 'SELECT * FROM t'), [[1, 10, 'x'], [2, null, 'y'], [3, 7, 'x']]));

test('select specific columns', () => assert.deepEqual(query(T, 'SELECT id, a FROM t'), [[1, 10], [2, null], [3, 7]]));

test('where with comparison', () => assert.deepEqual(query(T, 'SELECT id, a FROM t WHERE a > 5 ORDER BY a DESC'), [[1, 10], [3, 7]]));

test('integer division', () => assert.deepEqual(query(T, 'SELECT 7/2, 7/2.0 FROM t LIMIT 1'), [[3, 3.5]]));

test('negative integer division', () => assert.deepEqual(query(T, 'SELECT -7/2 FROM t LIMIT 1'), [[-3]]));

test('division by zero returns null', () => assert.deepEqual(query(T, 'SELECT 5/0 FROM t LIMIT 1'), [[null]]));

test('modulo operator', () => assert.deepEqual(query(T, 'SELECT 7%3 FROM t LIMIT 1'), [[1]]));

test('modulo by zero returns null', () => assert.deepEqual(query(T, 'SELECT 7%0 FROM t LIMIT 1'), [[null]]));

test('arithmetic with null', () => assert.deepEqual(query(T, 'SELECT 5 + null FROM t LIMIT 1'), [[null]]));

test('string concatenation', () => assert.deepEqual(query(T, 'SELECT s || id FROM t ORDER BY id LIMIT 1'), [['x1']]));

test('group by with count', () => assert.deepEqual(query(T, 'SELECT s, COUNT(*) FROM t GROUP BY s ORDER BY s'), [['x', 2], ['y', 1]]));

test('count distinct', () => assert.deepEqual(query(T, 'SELECT COUNT(DISTINCT s) FROM t'), [[2]]));

test('sum aggregate', () => assert.deepEqual(query(T, 'SELECT SUM(a) FROM t'), [[17]]));

test('avg aggregate', () => assert.deepEqual(query(T, 'SELECT AVG(a) FROM t'), [[8.5]]));

test('min max aggregate', () => assert.deepEqual(query(T, 'SELECT MIN(a), MAX(a) FROM t'), [[7, 10]]));

test('null handling in where', () => assert.deepEqual(query(T, 'SELECT id FROM t WHERE a IS NULL'), [[2]]));

test('is not null', () => assert.deepEqual(query(T, 'SELECT id FROM t WHERE a IS NOT NULL ORDER BY id'), [[1], [3]]));

test('like operator', () => assert.deepEqual(query(T, 'SELECT id FROM t WHERE s LIKE \'x\' ORDER BY id'), [[1], [3]]));

test('in operator', () => assert.deepEqual(query(T, 'SELECT id FROM t WHERE id IN (1, 3) ORDER BY id'), [[1], [3]]));

test('between operator', () => assert.deepEqual(query(T, 'SELECT id FROM t WHERE a BETWEEN 7 AND 10 ORDER BY id'), [[1], [3]]));

test('order by desc', () => assert.deepEqual(query(T, 'SELECT id FROM t ORDER BY a DESC'), [[1], [3], [2]]));

test('limit and offset', () => assert.deepEqual(query(T, 'SELECT id FROM t ORDER BY id LIMIT 2 OFFSET 1'), [[2], [3]]));

test('coalesce function', () => assert.deepEqual(query(T, 'SELECT COALESCE(a, 0) FROM t ORDER BY id'), [[10], [0], [7]]));

test('case when expression', () => assert.deepEqual(query(T, 'SELECT CASE WHEN a > 8 THEN \'high\' ELSE \'low\' END FROM t ORDER BY id'), [['high'], ['low'], ['low']]));

test('upper lower functions', () => assert.deepEqual(query(T, 'SELECT UPPER(s), LOWER(s) FROM t LIMIT 1'), [['X', 'x']]));

test('length function', () => assert.deepEqual(query(T, 'SELECT LENGTH(s) FROM t LIMIT 1'), [[1]]));

test('substr function', () => assert.deepEqual(query(T, 'SELECT SUBSTR(s, 1, 1) FROM t LIMIT 1'), [['x']]));

test('abs function', () => assert.deepEqual(query(T, 'SELECT ABS(-5) FROM t LIMIT 1'), [[5]]));

test('distinct select', () => assert.deepEqual(query(T, 'SELECT DISTINCT s FROM t ORDER BY s'), [['x'], ['y']]));

test('join inner', () => assert.deepEqual(query(T2, 'SELECT t1.id, t1.val, t2.val FROM t1 INNER JOIN t2 ON t1.id = t2.id ORDER BY t1.id'), [[1, 'a', 'x'], [2, 'b', 'y']]));

test('left join', () => assert.deepEqual(query(T2, 'SELECT t1.id, t2.val FROM t1 LEFT JOIN t2 ON t1.id = t2.id ORDER BY t1.id'), [[1, 'x'], [2, 'y'], [3, null]]));

test('union', () => assert.deepEqual(query(T3, 'SELECT n FROM nums WHERE n < 3 UNION SELECT n FROM nums WHERE n > 3 ORDER BY n'), [[1], [2], [4], [5]]));

test('union all', () => assert.deepEqual(query(T3, 'SELECT n FROM nums WHERE n = 1 UNION ALL SELECT n FROM nums WHERE n = 1'), [[1], [1]]));

test('having clause', () => assert.deepEqual(query(T, 'SELECT s, COUNT(*) as cnt FROM t GROUP BY s HAVING COUNT(*) > 1'), [['x', 2]]));

test('null comparison returns null', () => assert.deepEqual(query(T, 'SELECT id FROM t WHERE a = null LIMIT 1'), []));

test('three valued logic and', () => assert.deepEqual(query(T, 'SELECT id FROM t WHERE a > 5 AND s = \'x\' ORDER BY id'), [[1], [3]]));

test('three valued logic or with null', () => assert.deepEqual(query(T, 'SELECT id FROM t WHERE a IS NULL OR id = 1 ORDER BY id'), [[1], [2]]));

test('ifnull function', () => assert.deepEqual(query(T, 'SELECT IFNULL(a, 99) FROM t ORDER BY id'), [[10], [99], [7]]));

test('nullif function', () => assert.deepEqual(query(T, 'SELECT NULLIF(a, 10) FROM t ORDER BY id'), [[null], [null], [7]]));

test('aggregate with no rows', () => assert.deepEqual(query(T, 'SELECT COUNT(*) FROM t WHERE id > 100'), [[0]]));

test('sum of no rows', () => assert.deepEqual(query(T, 'SELECT SUM(a) FROM t WHERE id > 100'), [[null]]));

test('table alias', () => assert.deepEqual(query(T, 'SELECT x.id FROM t AS x WHERE x.a > 5'), [[1]]));

test('column alias in order by', () => assert.deepEqual(query(T, 'SELECT a AS val FROM t ORDER BY val DESC LIMIT 1'), [[10]]));

test('order by column number', () => assert.deepEqual(query(T, 'SELECT id, a FROM t ORDER BY 2 DESC'), [[1, 10], [3, 7], [2, null]]));

test('not like operator', () => assert.deepEqual(query(T, 'SELECT id FROM t WHERE s NOT LIKE \'y\' ORDER BY id'), [[1], [3]]));

test('like with percent', () => assert.deepEqual(query(T, 'SELECT id FROM t WHERE s LIKE \'%\' ORDER BY id'), [[1], [2], [3]]));

test('like with underscore', () => assert.deepEqual(query(T, 'SELECT id FROM t WHERE s LIKE \'_\' ORDER BY id'), [[1], [2], [3]]));

test('in with null', () => assert.deepEqual(query(T, 'SELECT id FROM t WHERE a IN (10, null) ORDER BY id'), [[1]]));

test('case simple form', () => assert.deepEqual(query(T, 'SELECT CASE s WHEN \'x\' THEN 1 WHEN \'y\' THEN 2 ELSE 0 END FROM t ORDER BY id'), [[1], [2], [1]]));

test('select from empty result', () => assert.deepEqual(query(T, 'SELECT * FROM t WHERE id > 1000'), []));

test('multiple aggregates', () => assert.deepEqual(query(T, 'SELECT COUNT(*), SUM(a), AVG(a), MIN(a), MAX(a) FROM t'), [[3, 17, 8.5, 7, 10]]));

test('group by with null', () => assert.deepEqual(query(T, 'SELECT a, COUNT(*) FROM t GROUP BY a ORDER BY a'), [[null, 1], [7, 1], [10, 1]]));

test('order by null first ascending', () => assert.deepEqual(query(T, 'SELECT id FROM t ORDER BY a ASC'), [[2], [3], [1]]));

test('order by null last descending', () => assert.deepEqual(query(T, 'SELECT id FROM t ORDER BY a DESC'), [[1], [3], [2]]));

test('error on nonexistent table', () => assert.throws(() => query(T, 'SELECT * FROM nonexistent'), Error));

test('error on nonexistent column', () => assert.throws(() => query(T, 'SELECT nonexistent FROM t'), Error));

test('error on syntax error', () => assert.throws(() => query(T, 'SELECT FROM t'), Error));

test('case insensitive keywords', () => assert.deepEqual(query(T, 'select id from t where a > 5 order by a desc limit 1'), [[1, 10]]));

test('case insensitive identifiers', () => assert.deepEqual(query(T, 'SELECT ID FROM T WHERE A > 5 ORDER BY A DESC LIMIT 1'), [[1]]));

test('string escape single quote', () => assert.deepEqual(query(T, 'SELECT \'it\'\'s\' FROM t LIMIT 1'), [["it's"]]));

test('cross join implicit', () => assert.deepEqual(query(T2, 'SELECT t1.id, t2.id FROM t1, t2 WHERE t1.id = 1 AND t2.id = 1'), [[1, 1]]));

test('substr with negative index', () => assert.deepEqual(query(T, 'SELECT SUBSTR(s, -1) FROM t LIMIT 1'), [['x']]));

test('substr with zero index', () => assert.deepEqual(query(T, 'SELECT SUBSTR(s, 0) FROM t LIMIT 1'), [['x']]));

test('count with null values', () => assert.deepEqual(query(T, 'SELECT COUNT(a) FROM t'), [[2]]));

test('not operator', () => assert.deepEqual(query(T, 'SELECT id FROM t WHERE NOT (a > 8) ORDER BY id'), [[2], [3]]));

test('comparison operators', () => assert.deepEqual(query(T, 'SELECT id FROM t WHERE a >= 7 AND a <= 10 ORDER BY id'), [[1], [3]]));

test('string comparison', () => assert.deepEqual(query(T, 'SELECT id FROM t WHERE s > \'w\' ORDER BY id'), [[1], [2], [3]]));

test('number to string never equal', () => assert.deepEqual(query(T, 'SELECT id FROM t WHERE id = \'1\''), []));

test('select with expression', () => assert.deepEqual(query(T, 'SELECT id + 1 FROM t ORDER BY id'), [[2], [3], [4]]));

test('select with multiple expressions', () => assert.deepEqual(query(T, 'SELECT id * 2, a + 1 FROM t ORDER BY id LIMIT 1'), [[2, 11]]));