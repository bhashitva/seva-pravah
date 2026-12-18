const {test}=require('node:test');
const assert=require('node:assert/strict');
const core=require('../public/i18n-core.js');
const dictionary={'नया':'New','भाषा':'Language','{0} अभिलेख':'{0} records','{0} में से {1} टिकट दिख रहे हैं':'Showing {1} of {0} tickets','{0} का प्रतिनिधि':'Assignee for {0}'};
const lookup=key=>dictionary[key]||key;
test('only owned static strings are translated, preserving inserted business content',()=>{
  assert.equal(core.template(['<b>नया</b><p>','</p>'],['नया'],lookup,true),'<b>New</b><p>नया</p>');
  assert.equal(core.template(['<label aria-label="',' का प्रतिनिधि">भाषा</label>'],['नया'],lookup,true),'<label aria-label="Assignee for नया">Language</label>');
});
test('template slots are local to each HTML segment and can be reordered',()=>{
  assert.equal(core.template(['<b>',' अभिलेख</b><p>',' में से ',' टिकट दिख रहे हैं</p>'],[12,20,5],lookup,true),'<b>12 records</b><p>Showing 5 of 20 tickets</p>');
});
test('translations cannot add HTML; dynamic escaped content remains escaped exactly once',()=>{
  assert.equal(core.template(['<p>नया ','</p>'],[core.htmlEscape('<script>')],()=>'<img onerror="x"> {0}',true),'<p>&lt;img onerror=&quot;x&quot;&gt; &lt;script&gt;</p>');
});
test('user-supplied marker-like strings are never expanded recursively',()=>{
  assert.equal(core.template(['नया ',' ', ''],['\uE0001\uE001','private'],key=>key,true),'नया \uE0001\uE001 private');
});
test('catalog keys match the runtime normalization and preserve whitespace',()=>{
  assert.deepEqual(core.keys('<p> \uE0004\uE001 अभिलेख </p>',true),['{0} अभिलेख']);
  assert.equal(core.segment('  नया \n',lookup),'  New \n');
});
test('translated option labels preserve stored values, classes, and identifiers',()=>{
  assert.equal(core.html('<option value="नया" data-id="नया" class="new">नया</option>',lookup),'<option value="नया" data-id="नया" class="new">New</option>');
});
