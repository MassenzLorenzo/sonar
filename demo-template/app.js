import { addTodo, toggleTodo, removeTodo, countRemaining } from './todo.js';

let todos = [
  { id: 1, text: 'Preparare il pitch', done: true },
  { id: 2, text: 'Provare la demo', done: false },
  { id: 3, text: 'Bere un caffè', done: false },
];

const form = document.querySelector('#new-todo-form');
const input = document.querySelector('#new-todo');
const list = document.querySelector('#todo-list');
const counter = document.querySelector('#counter');

function render() {
  list.replaceChildren();
  for (const t of todos) {
    const li = document.createElement('li');
    if (t.done) li.classList.add('done');

    const label = document.createElement('label');
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = t.done;
    checkbox.dataset.id = t.id;
    checkbox.dataset.action = 'toggle';
    label.append(checkbox, ' ', t.text);

    const del = document.createElement('button');
    del.type = 'button';
    del.textContent = 'Elimina';
    del.setAttribute('aria-label', `Elimina ${t.text}`);
    del.dataset.id = t.id;
    del.dataset.action = 'remove';

    li.append(label, del);
    list.append(li);
  }
  const n = countRemaining(todos);
  counter.textContent = n === 1 ? '1 attività da fare' : `${n} attività da fare`;
}

form.addEventListener('submit', (e) => {
  e.preventDefault();
  todos = addTodo(todos, input.value);
  input.value = '';
  render();
});

list.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action]');
  if (!el) return;
  const id = Number(el.dataset.id);
  if (el.dataset.action === 'toggle') todos = toggleTodo(todos, id);
  if (el.dataset.action === 'remove') todos = removeTodo(todos, id);
  render();
});

render();
