import { expect, it } from 'vitest';
import { parseReport, reportHTML } from './report';
it('renders notes as text without loading remote markup',()=>{
  const html=reportHTML(['<img src="test"> & <script>']);
  expect(html).not.toContain('<img');
  expect(html).toContain('&lt;script&gt;');
  expect(html).toContain("default-src 'none'");
});
it('rejects malformed report rows',()=>{
  expect(()=>parseReport({lines:[],subjects:[],summary:[],heading:'',csv:'',rows:[{}]})).toThrow();
});
