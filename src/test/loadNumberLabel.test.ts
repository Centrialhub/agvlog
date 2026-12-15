import {expect,it} from 'vitest';
import {formatLoadNumber} from '@/lib/loads/loadNumberLabel';
it('shortens canonical year-prefixed labels while preserving significant zeros and custom identifiers',()=>{
 expect(formatLoadNumber('20261009')).toBe('1009');expect(formatLoadNumber('20260997')).toBe('0997');expect(formatLoadNumber('20271009')).toBe('1009');
 expect(formatLoadNumber('Carga 20261009')).toBe('Carga 20261009');expect(formatLoadNumber('1009')).toBe('1009');expect(formatLoadNumber(undefined)).toBe('');
});
