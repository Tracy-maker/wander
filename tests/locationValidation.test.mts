import test from 'node:test';
import assert from 'node:assert/strict';
import {locationInputError} from '../src/utils/locationValidation.mjs';
test('valid multilingual city and address formats',()=>{for(const q of ['Melbourne','深圳','São Paulo','Aix-en-Provence','12 Collins St, Melbourne','東京','Paris, France'])assert.equal(locationInputError(q),'',q);});
test('invalid empty, numeric, symbol, URL and long values',()=>{for(const q of ['', '   ', '12345','!!!','<script>','https://example.com','a'.repeat(101),'abc\nxyz'])assert.ok(locationInputError(q),q);});
test('coordinate ranges and city-only inputs',()=>{assert.equal(locationInputError('-37.81, 144.96',{coordinates:true}),'');assert.equal(locationInputError('90, -180',{coordinates:true}),'');for(const q of ['91,0','0,181','-91,-181'])assert.ok(locationInputError(q,{coordinates:true}));assert.ok(locationInputError('1,2'));});
