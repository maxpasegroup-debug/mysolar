import {listingAreasMaxLength} from '../../shared/listing-areas.js';
import {companyLocation} from './location.js';
import {resolveBusinessPreset} from './presets.js';
import * as v from '../validation.js';
import { badInput } from '../errors.js';
import { config } from '../config.js';
export const services=['solar_panels','inverters','batteries','rooftop_installation','maintenance','energy_consultation'];
export function bool(value){if(typeof value!=='boolean')throw badInput();return value;}
export function revision(value){if(!Number.isSafeInteger(value)||value<1)throw badInput('Refresh the company details before continuing.');return value;}
export function plain(value,label,max=500,min=0){const result=v.text(value,label,max,min);if(/[<>]/.test(result))throw badInput(`Use plain text for ${label}.`);return result;}
export function paragraph(value,label='description',max=500){const result=v.description(value,max,label);if(/[<>]/.test(result))throw badInput(`Use plain text for ${label}.`);return result;}
export function website(value){if(value==='')return '';let url;try{url=new URL(value);}catch{throw badInput('Enter a complete HTTPS website URL.');}if(url.protocol!=='https:'||url.username||url.password||url.port||value.length>500||/[<>\s]/.test(value))throw badInput('Use a valid HTTPS URL without credentials or a custom port.');return url.href;}
export function logo(value){if(value==='')return '';const url=new URL(website(value));if(!config.logoHosts.includes(url.hostname)||! /\.(png|jpe?g|webp)$/i.test(url.pathname)||url.search||url.hash)throw badInput('Use a PNG, JPEG or WebP HTTPS logo from a configured logo host, without query parameters.');return url.href;}
export function domain(value){if(value==='')return '';const result=v.text(value,'requested domain',253).toLowerCase();if(! /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(result))throw badInput('Enter a domain name without a scheme, path or port.');return result;}
function luminance(hex){const channels=hex.slice(1).match(/../g).map(value=>parseInt(value,16)/255).map(value=>value<=.04045?value/12.92:((value+.055)/1.055)**2.4);return .2126*channels[0]+.7152*channels[1]+.0722*channels[2];}
export function color(value,contrast=false){if(typeof value!=='string'||!/^#[0-9a-f]{6}$/i.test(value))throw badInput('Use a six-digit hex colour.');if(contrast&&1.05/(luminance(value)+.05)<4.5)throw badInput('Choose a darker primary and secondary colour so white text stays readable.');return value.toLowerCase();}
export function list(value,label,allowed=null){if(!Array.isArray(value)||value.length<1||value.length>20)throw badInput(`Choose between 1 and 20 ${label}.`);return [...new Set(value.map(item=>allowed?v.choice(item,allowed,label):plain(item,label,100,1)))];}
export function listingAreas(value){
  if(!Array.isArray(value)||!value.length)throw badInput('Add at least one service area.');
  const names=[...new Set(value.map(item=>plain(item,'service area',100,1)))];
  if(names.join(',').length>listingAreasMaxLength)throw badInput('The service areas exceed the listing field length.');
  return names;
}
export function profile(input){v.body(input,['revision','legalName','displayName','businessType','businessPreset','contactPerson','email','phone','address','state','district','pin','language','website','countryCode'],['revision','legalName','displayName','businessType','contactPerson','email','phone','address','state','district','pin','language','website']);companyLocation(input);if(!/^[1-9]\d{5}$/.test(input.pin))throw badInput('Enter a six-digit Indian PIN code.');const phone=v.phone(input.phone);if(!phone)throw badInput('Enter a business phone number.');return {revision:revision(input.revision),legalName:plain(input.legalName,'legal name',150,1),displayName:plain(input.displayName,'display name',100,1),...resolveBusinessPreset(input.businessType,input.businessPreset),contactPerson:plain(input.contactPerson,'contact person',100,1),email:v.email(input.email),phone,address:plain(input.address,'address',300,1),state:plain(input.state,'state',100,1),district:plain(input.district,'district',100,1),pin:input.pin,language:v.choice(input.language,['en','ml','ta'],'language'),website:website(input.website)};}
const brandFields=['revision','publicName','logoUrl','primary','secondary','accent','welcome','email','phone','description','appearance','requestedDomain'];
function publicMapPin({publicLatitude,publicLongitude}) {
  if(publicLatitude===undefined && publicLongitude===undefined) return {};
  if(publicLatitude===null && publicLongitude===null) return {publicLatitude:null,publicLongitude:null};
  if(!Number.isFinite(publicLatitude) || Math.abs(publicLatitude)>90 || !Number.isFinite(publicLongitude) || Math.abs(publicLongitude)>180)
    throw badInput('Enter both a latitude from -90 to 90 and a longitude from -180 to 180, or clear both.');
  return {publicLatitude,publicLongitude};
}
export function brand(input) {
  v.body(input,[...brandFields,'publicLatitude','publicLongitude'],brandFields);
  return {
    revision:revision(input.revision),publicName:plain(input.publicName,'public name',100,1),logoUrl:logo(input.logoUrl),
    primary:color(input.primary,true),secondary:color(input.secondary,true),accent:color(input.accent),
    welcome:plain(input.welcome,'welcome text',200),email:input.email===''?'':v.email(input.email),phone:v.phone(input.phone),
    description:paragraph(input.description),appearance:v.choice(input.appearance,['warm','clean'],'appearance'),
    requestedDomain:domain(input.requestedDomain),...publicMapPin(input)
  };
}
export function business(input){v.body(input,['revision','services','rooftop','areas','contactMethod','marketplaceRequested']);return {revision:revision(input.revision),services:list(input.services,'services',services),rooftop:bool(input.rooftop),areas:listingAreas(input.areas),contactMethod:v.choice(input.contactMethod,['email','phone'],'contact method'),marketplaceRequested:bool(input.marketplaceRequested)};}
export function publicListing(input){v.body(input,['publicName','logoUrl','description','services','areas','contactMethod','marketplaceRequested']);return {publicName:plain(input.publicName,'public name',100,1),logoUrl:logo(input.logoUrl),description:paragraph(input.description,'company description'),services:list(input.services,'services',services),areas:listingAreas(input.areas),contactMethod:v.choice(input.contactMethod,['email','phone'],'contact method'),marketplaceRequested:bool(input.marketplaceRequested)};}
