import test from 'node:test';
import assert from 'node:assert/strict';
import { converter, daFormaDoEspelho, buscarConcurso, buscarUltimoDeTodas,
  statusDaAtualizacao } from './atualizar-resultados.mjs';

const oficial = (numero = 100, extras = {}) => ({
  numero, dataApuracao: '29/12/2026', listaDezenas: ['06','05','04','03','02','01'], ...extras,
});
const espelho = (concurso = 100, extras = {}) => ({
  concurso, data: '29/12/2026', dezenas: ['01','02','03','04','05','06'], ...extras,
});
const ok = body => ({ok:true, json: async () => body});
const http = status => ({ok:false, status});
function simular(t, responder) {
  const urls = [];
  t.mock.method(globalThis, 'fetch', async url => {
    urls.push(url);
    return responder(url);
  });
  return urls;
}
test('concurso exato: fonte oficial válida tem prioridade', async t => {
  const urls = simular(t, () => ok(oficial()));
  const r = await buscarConcurso('mega-sena', 100);
  assert.equal(r.origem, 'caixa');
  assert.deepEqual(r.dezenas, [1,2,3,4,5,6]);
  assert.equal(urls.length, 1);
  assert.match(urls[0], /megasena\/100$/);
});
test('403 da Caixa: espelho atual pode recuperar apenas o número pedido', async t => {
  const urls = simular(t, url => url.includes('caixa.gov.br') ? http(403) : ok(espelho()));
  const r = await buscarConcurso('mega-sena', 100);
  assert.equal(r.concurso, 100);
  assert.equal(r.origem, 'espelho');
  assert.equal(urls.length, 2);
  assert.match(urls[1], /guidi\.dev\.br\/loteria\/megasena\/100$/);
});
test('primeira fonte devolve outro número: tenta as seguintes sem gravá-lo', async t => {
  const urls = simular(t, url => url.includes('caixa.gov.br') ? ok(oficial(99)) :
    url.includes('guidi') ? ok(espelho(101)) : ok(espelho()));
  const r = await buscarConcurso('mega-sena', 100);
  assert.equal(r.concurso, 100);
  assert.equal(urls.length, 3);
  assert.match(urls[2], /herokuapp\.com\/api\/megasena\/100$/);
});
test('todas as fontes respondem outro concurso: nada é aceito', async t => {
  simular(t, url => url.includes('caixa.gov.br') ? ok(oficial(99)) : ok(espelho(99)));
  await assert.rejects(buscarConcurso('mega-sena', 100), /esperava 100/);
});
test('último concurso: escolhe a fonte mais recente que passou na validação', async t => {
  simular(t, url => url.includes('caixa.gov.br') ? ok(oficial(99)) :
    url.includes('guidi') ? ok(espelho(100)) : ok(espelho(101, {dezenas:[1,1,3,4,5,6]})));
  const v = await buscarUltimoDeTodas('megasena', 'mega-sena');
  assert.equal(v.r.concurso, 100);
  assert.equal(v.fonte, 'espelho-guidi');
  assert.equal(v.r.origem, 'espelho');
});
test('dados inválidos, incompletos ou ambíguos não contaminam o acervo', () => {
  for (const extras of [
    {listaDezenas:[1,1,2,3,4,5]},
    {listaDezenas:[1,2,3,4,5,61]},
    {listaDezenas:['1x',2,3,4,5,6]},
    {listaDezenas:[1,2,3,4,5,6,null]},
    {numero:'100x'}, {numero:0}, {dataApuracao:'31/02/2026'}, {dataApuracao:''},
  ]) assert.throws(() => converter(oficial(100,extras),'mega-sena'));
  assert.throws(() => converter(daFormaDoEspelho(espelho(100,
    {dezenas:[1,2,3,4,5,6,7,8,9,10,11,12]})), 'dupla-sena'));
  const d=converter(oficial(100,{listaDezenasSegundoSorteio:[7,8,9,10,11,12]}),'dupla-sena');
  assert.deepEqual(d.dezenas,[1,2,3,4,5,6]);
  assert.deepEqual(d.dezenasSegundoSorteio,[7,8,9,10,11,12]);
  assert.equal(converter(oficial(),'dupla-sena').dezenasSegundoSorteio,undefined);
});
test('Lotomania conserva 00 e valida as vinte dezenas', () => {
  const d = converter(oficial(100,{listaDezenas:Array.from({length:20},(_,i)=>String(i).padStart(2,'0'))}), 'lotomania');
  assert.equal(d.dezenas.length,20);
  assert.equal(d.dezenas[0],0);
});
test('status distingue êxito, parcial e falha total mesmo com atraso', () => {
  assert.equal(statusDaAtualizacao(0,0,8),0);
  assert.equal(statusDaAtualizacao(1,0,8),2);
  assert.equal(statusDaAtualizacao(0,2,8),2);
  assert.equal(statusDaAtualizacao(1,2,8),2);
  assert.equal(statusDaAtualizacao(8,8,8),1);
});

import {mkdtempSync, mkdirSync, copyFileSync, writeFileSync, readFileSync, rmSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';

const raiz = fileURLToPath(new URL('../', import.meta.url));
const formatos = {
  'mega-sena': ['megasena',6], lotofacil:['lotofacil',15], quina:['quina',5],
  lotomania:['lotomania',20], 'dupla-sena':['duplasena',6],
  'dia-de-sorte':['diadesorte',7], timemania:['timemania',7],
  'mais-milionaria':['maismilionaria',6],
};
function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(),'lotolab-resultados-'));
  t.after(() => rmSync(dir,{recursive:true,force:true}));
  for (const sub of ['ferramentas','ui','dados']) mkdirSync(join(dir,sub));
  const script = 'ferramentas/atualizar-resultados.mjs';
  for (const f of [script,'ui/lab-core.js']) copyFileSync(join(raiz,f),join(dir,f));
  const data = new Date().toISOString().slice(0,10);
  for (const [m,[slug,k]] of Object.entries(formatos)) {
    const anterior = {modalidade:m, concurso:99, data,
      dezenas:Array.from({length:k},(_,i)=>i+1), origem:'caixa'};
    writeFileSync(join(dir,'dados',m+'.json'), JSON.stringify({modalidade:m,concursos:[anterior],total:1}));
  }
  const porSlug=Object.fromEntries(Object.values(formatos));
  const preload=join(dir,'rede.mjs');
  writeFileSync(preload, `
    const formatos=${JSON.stringify(porSlug)};
    globalThis.fetch=async url=>{
      const u=new URL(url), partes=u.pathname.split('/'), slug=partes.find(x=>x in formatos);
      if (process.env.FALHA_TOTAL==='1'||u.hostname.includes('caixa.gov.br')||slug==='duplasena')
        return {ok:false,status:403};
      return {ok:true,json:async()=>({concurso:100,data:${JSON.stringify(data)},
        dezenas:Array.from({length:formatos[slug]},(_,i)=>i+1)})};
    };
  `);
  const executar = env => spawnSync(process.execPath,['--import',preload,join(dir,script)],
    {encoding:'utf8',env:{...process.env,...env}});
  const ler = m => readFileSync(join(dir,'dados',m+'.json'),'utf8');
  return {dir, executar, ler};
}

test('execução real: sete modalidades avançam e a indisponível fica intacta', t => {
  const f=fixture(t), antes=f.ler('dupla-sena');
  const r=f.executar({FALHA_TOTAL:'0'});
  assert.equal(r.status,2,r.stderr);
  assert.equal(f.ler('dupla-sena'),antes);
  for (const m of Object.keys(formatos).filter(x=>x!=='dupla-sena')) {
    const d=JSON.parse(f.ler(m));
    assert.deepEqual(d.concursos.map(c=>c.concurso),[99,100]);
    assert.equal(d.concursos[0].origem,'caixa');
    assert.equal(d.concursos[1].origem,'espelho');
  }
});
test('execução real: falha total conserva todos os arquivos e sinaliza erro fatal', t => {
  const f=fixture(t);
  const antes=Object.keys(formatos).map(f.ler);
  const r=f.executar({FALHA_TOTAL:'1'});
  assert.equal(r.status,1,r.stderr);
  assert.deepEqual(Object.keys(formatos).map(f.ler),antes);
});
test('execução real: acervo ilegível não é substituído por resultado novo', t => {
  const f=fixture(t);
  const caminho=join(f.dir,'dados','mega-sena.json');
  writeFileSync(caminho,'{corrompido');
  assert.equal(f.executar({FALHA_TOTAL:'0'}).status,1);
  assert.equal(readFileSync(caminho,'utf8'),'{corrompido');
});
test('workflow aceita somente código parcial 2 antes das travas de publicação', t => {
  const workflow=readFileSync(join(raiz,'.github','workflows','resultados.yml'),'utf8');
  const bloco=workflow.split('      - name: Buscar resultados\n')[1].split('      - name: Repor')[0];
  const comando=bloco.split('        run: |\n')[1].split('\n')
    .map(line=>line.replace(/^          /,'')).join('\n')
    .replace(/\$\{\{ [^}]+ \}\}/g,'');
  const dir=mkdtempSync(join(tmpdir(),'lotolab-workflow-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const node=join(dir,'node');
  writeFileSync(node,'#!/bin/sh\nexit "$STATUS_MOCK"\n',{mode:0o755});
  for (const [codigo,esperado,saida] of [[0,0,'parcial=false'],[2,0,'parcial=true'],[1,1,''],[3,3,'']]) {
    const output=join(dir,'output-'+codigo);
    writeFileSync(output,'');
    const r=spawnSync('bash',['-e','-c',comando],{encoding:'utf8',
      env:{...process.env,PATH:dir+':'+process.env.PATH,STATUS_MOCK:String(codigo),GITHUB_OUTPUT:output}});
    assert.equal(r.status,esperado,r.stderr);
    assert.equal(readFileSync(output,'utf8').trim(),saida);
  }
  assert.ok(workflow.indexOf('Conferir o motor antes de publicar') < workflow.indexOf('Commitar o que mudou'));
  assert.ok(workflow.indexOf('Commitar o que mudou') < workflow.indexOf('Sinalizar atualização parcial'));
});
