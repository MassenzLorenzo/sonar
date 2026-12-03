// Logica della lista attività: funzioni pure, usate sia dal browser sia dai test.
// Nessuna funzione modifica l'array ricevuto: restituiscono sempre un array nuovo.

export function addTodo(todos, text) {
  const clean = String(text ?? '').trim();
  if (!clean) return todos;
  const id = todos.reduce((max, t) => Math.max(max, t.id), 0) + 1;
  return [...todos, { id, text: clean, done: false }];
}

export function toggleTodo(todos, id) {
  return todos.map((t) => (t.id === id ? { ...t, done: !t.done } : t));
}

export function removeTodo(todos, id) {
  return todos.filter((t) => t.id !== id);
}

export function countRemaining(todos) {
  return todos.filter((t) => !t.done).length;
}
