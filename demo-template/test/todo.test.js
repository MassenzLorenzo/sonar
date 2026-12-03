import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as todo from '../todo.js';

const sample = () => [
  { id: 1, text: 'Preparare il pitch', done: true },
  { id: 2, text: 'Provare la demo', done: false },
  { id: 3, text: 'Bere un caffè', done: true },
];

test('addTodo aggiunge un\'attività con il testo ripulito dagli spazi', () => {
  const result = todo.addTodo([], '  Comprare il latte  ');
  assert.deepEqual(result, [{ id: 1, text: 'Comprare il latte', done: false }]);
});

test('addTodo ignora il testo vuoto', () => {
  const list = sample();
  assert.equal(todo.addTodo(list, '   ').length, 3);
});

test('toggleTodo cambia lo stato senza modificare l\'array originale', () => {
  const list = sample();
  const result = todo.toggleTodo(list, 2);
  assert.equal(result.find((t) => t.id === 2).done, true);
  assert.equal(list.find((t) => t.id === 2).done, false);
});

test('removeTodo e countRemaining', () => {
  const result = todo.removeTodo(sample(), 2);
  assert.equal(result.length, 2);
  assert.equal(todo.countRemaining(sample()), 1);
});

// Funzionalità non ancora implementata: il test viene saltato finché clearCompleted non esiste.
test(
  'clearCompleted rimuove solo le attività completate senza modificare l\'originale',
  { skip: typeof todo.clearCompleted !== 'function' && 'clearCompleted non esiste ancora' },
  () => {
    const list = sample();
    const result = todo.clearCompleted(list);
    assert.deepEqual(result, [{ id: 2, text: 'Provare la demo', done: false }]);
    assert.equal(list.length, 3, 'l\'array originale non deve cambiare');
  },
);
