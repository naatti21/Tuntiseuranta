import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';

const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
assert.match(app, /main\(\);\s*$/);
const source = app.replace(/main\(\);\s*$/, '');

function makeApp() {
  const elements = new Map();
  const element = id => {
    if (!elements.has(id)) elements.set(id, {
      value: '', options: [], textContent: '', checked: false,
      classList: { add() {}, remove() {}, toggle() {} },
      replaceChildren() { this.options = []; },
      add(option) { this.options.push(option); },
      reset() {}
    });
    return elements.get(id);
  };
  const ctx = vm.createContext({
    window: {}, navigator: { onLine: true },
    document: { getElementById: element, querySelectorAll: () => [] },
    Option: class { constructor(text, value) { Object.assign(this, { text, value }); } },
    fixtures: {
      memberships: [
        {user_id:'lead', display_name:'Test lead', role:'supervisor', active:true},
        {user_id:'worker', display_name:'Test worker', role:'employee', active:true}
      ],
      organizations: [{name:'Test organization'}],
      worksites: [
        {id:'active',name:'Active site',active:true},
        {id:'second',name:'Another active site',active:true},
        {id:'old',name:'Original site',active:false},
        {id:'other-old',name:'Unrelated archived site',active:false}
      ],
      time_entries: [{
        id:'returned', employee_id:'worker', worksite_id:'old', start_at:'2026-11-25T07:00:00Z',
        end_at:'2026-11-25T15:00:00Z', break_minutes:0, note:'Original note', status:'needs_changes'
      }]
    }
  });
  vm.runInContext(source, ctx);
  vm.runInContext(`
    session = {user:{id:'lead'}};
    client = {from(table) { return {select() {
      const result = {data:fixtures[table], error:null};
      return table === 'time_entries' ? {order() { return this; }, limit: () => Promise.resolve(result)} : Promise.resolve(result);
    }}; }};
    show=renderMine=renderLead=renderSites=clearFeedback=calculate=syncUnpaidBreak=()=>{};
    feedback=(m,t)=>{ if(t==='err') throw new Error(m); };
  `,ctx);
  return {element, run: js => vm.runInContext(js, ctx)};
}

test('refresh keeps an open correction on its employee and original archived worksite', async () => {
  const {element, run} = makeApp();
  await run('loadData()');
  run("editEntry('returned'); setView('lead')");
  element('reason').value = 'Test explanation';
  element('note').value = 'Edited note';
  await run('loadData()');
  run("setView('new')");
  assert.equal(element('worksite').value,'old');
  assert.equal(element('worker').value,'worker');
  assert.equal(element('reason').value,'Test explanation');
  assert.equal(element('note').value,'Edited note');
  assert.ok(element('worksite').options.some(o=>o.value==='old'));
  assert.ok(!element('worksite').options.some(o=>o.value==='other-old'));
  run('resetForm()');
  assert.ok(!element('worksite').options.some(o=>o.value==='old'));
  assert.equal(element('worker').value,'lead');
});

test('refresh preserves an explicitly selected active worksite in a correction', async () => {
  const {element, run} = makeApp();
  await run('loadData()');
  run("editEntry('returned')");
  element('worksite').value = 'second';
  await run('loadData()');
  assert.equal(element('worksite').value,'second');
  assert.equal(element('worker').value,'worker');
});
