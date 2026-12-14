"use strict"
const $ = id => document.getElementById(id)
const data = JSON.parse($('data').textContent)
$('data').remove()
const labels = data.labels
const html = value => String(value).replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]))
function table(headers,rows){
  return '<table><thead><tr>'+headers.map(s=>'<th scope="col">'+html(s)+'</th>').join('')+
    '</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(value=>'<td>'+value+'</td>').join('')+'</tr>').join('')+'</tbody></table>'
}
