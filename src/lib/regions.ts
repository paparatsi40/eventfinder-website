// The regions of each country: every event holds one of these, so that each city has
// one address. Only the forms, the import and the search for addresses need this file.
import { COUNTRIES, type CountryCode } from './countries.ts';
import { slugBase, STATES } from './places.ts';

/** "Name:ISO code:other names". What is saved is the name, or the short code where there is one (countries.ts). */
const LISTS: Partial<Record<CountryCode, string>> = {
  MX:
    'AGS:AGU|BC:BCN|BCS:BCS|CAMP:CAM|CDMX:CMX:DF:Distrito Federal:México D.F.|CHIH:CHH|CHIS:CHP|COAH:COA:Coahuila de Zaragoza|COL:COL|DGO:DUR|' +
    'GRO:GRO|GTO:GUA|HGO:HID|JAL:JAL|MEX:MEX:México:Edomex:Edo Mex|MICH:MIC:Michoacán de Ocampo|MOR:MOR|NAY:NAY|NL:NLE|OAX:OAX|' +
    'PUE:PUE|QRO:QUE|QROO:ROO:Q Roo|SIN:SIN|SLP:SLP|SON:SON|TAB:TAB|TAMPS:TAM|TLAX:TLA|' +
    'VER:VER:Veracruz de Ignacio de la Llave|YUC:YUC|ZAC:ZAC',
  CA: 'AB:AB|BC:BC|MB:MB|NB:NB|NL:NL:Newfoundland|NS:NS|NT:NT|NU:NU|ON:ON|PE:PE:PEI|QC:QC:Québec|SK:SK|YT:YT',
  GT:
    'Alta Verapaz:16|Baja Verapaz:15|Chimaltenango:04|Chiquimula:20|El Progreso:02|Escuintla:05|Guatemala:01|Huehuetenango:13|' +
    'Izabal:18|Jalapa:21|Jutiapa:22|Petén:17|Quetzaltenango:09|Quiché:14|Retalhuleu:11|Sacatepéquez:03|San Marcos:12|' +
    'Santa Rosa:06|Sololá:07|Suchitepéquez:10|Totonicapán:08|Zacapa:19',
  SV:
    'Ahuachapán:AH|Cabañas:CA|Chalatenango:CH|Cuscatlán:CU|La Libertad:LI|La Paz:PA|La Unión:UN|Morazán:MO|San Miguel:SM|' +
    'San Salvador:SS|San Vicente:SV|Santa Ana:SA|Sonsonate:SO|Usulután:US',
  HN:
    'Atlántida:AT|Choluteca:CH|Colón:CL|Comayagua:CM|Copán:CP|Cortés:CR|El Paraíso:EP|Francisco Morazán:FM|Gracias a Dios:GD|' +
    'Intibucá:IN|Islas de la Bahía:IB|La Paz:LP|Lempira:LE|Ocotepeque:OC|Olancho:OL|Santa Bárbara:SB|Valle:VA|Yoro:YO',
  NI:
    'Boaco:BO|Carazo:CA|Chinandega:CI|Chontales:CO|Costa Caribe Norte:AN:RAAN|Costa Caribe Sur:AS:RAAS|Estelí:ES|Granada:GR|' +
    'Jinotega:JI|León:LE|Madriz:MD|Managua:MN|Masaya:MS|Matagalpa:MT|Nueva Segovia:NS|Río San Juan:SJ|Rivas:RI',
  CR: 'Alajuela:A|Cartago:C|Guanacaste:G|Heredia:H|Limón:L|Puntarenas:P|San José:SJ',
  PA:
    'Bocas del Toro:1|Chiriquí:4|Coclé:2|Colón:3|Darién:5|Emberá-Wounaan:EM:Emberá|Guna Yala:KY|Herrera:6|Los Santos:7|' +
    'Naso Tjër Di:NT|Ngäbe-Buglé:NB|Panamá:8|Panamá Oeste:10|Veraguas:9',
  DO:
    'Azua:02|Bahoruco:03:Baoruco|Barahona:04|Dajabón:05|Distrito Nacional:01|Duarte:06|El Seibo:08|Elías Piña:07|Espaillat:09|' +
    'Hato Mayor:30|Hermanas Mirabal:19|Independencia:10|La Altagracia:11|La Romana:12|La Vega:13|María Trinidad Sánchez:14|' +
    'Monseñor Nouel:28|Monte Cristi:15|Monte Plata:29|Pedernales:16|Peravia:17|Puerto Plata:18|Samaná:20|San Cristóbal:21|' +
    'San José de Ocoa:31|San Juan:22|San Pedro de Macorís:23|Sánchez Ramírez:24|Santiago:25|Santiago Rodríguez:26|' +
    'Santo Domingo:32|Valverde:27',
  CO:
    'Amazonas:AMA|Antioquia:ANT|Arauca:ARA|Atlántico:ATL|DC:DC:Bogotá:Distrito Capital de Bogotá:Bogotá Distrito Capital|Bolívar:BOL|Boyacá:BOY|' +
    'Caldas:CAL|Caquetá:CAQ|Casanare:CAS|Cauca:CAU|Cesar:CES|Chocó:CHO|Córdoba:COR|Cundinamarca:CUN|Guainía:GUA|' +
    'Guaviare:GUV|Huila:HUI|La Guajira:LAG|Magdalena:MAG|Meta:MET|Nariño:NAR|Norte de Santander:NSA|Putumayo:PUT|' +
    'Quindío:QUI|Risaralda:RIS|San Andrés y Providencia:SAP:San Andrés, Providencia y Santa Catalina|Santander:SAN|Sucre:SUC|' +
    'Tolima:TOL|Valle del Cauca:VAC|Vaupés:VAU|Vichada:VID',
  VE:
    'Amazonas:Z|Anzoátegui:B|Apure:C|Aragua:D|Barinas:E|Bolívar:F|Carabobo:G|Cojedes:H|Delta Amacuro:Y|' +
    'Dependencias Federales:W|Distrito Capital:A|Falcón:I|Guárico:J|La Guaira:X:Vargas|Lara:K|Mérida:L|Miranda:M|Monagas:N|' +
    'Nueva Esparta:O|Portuguesa:P|Sucre:R|Táchira:S|Trujillo:T|Yaracuy:U|Zulia:V',
  EC:
    'Azuay:A|Bolívar:B|Cañar:F|Carchi:C|Chimborazo:H|Cotopaxi:X|El Oro:O|Esmeraldas:E|Galápagos:W|Guayas:G|Imbabura:I|' +
    'Loja:L|Los Ríos:R|Manabí:M|Morona Santiago:S|Napo:N|Orellana:D|Pastaza:Y|Pichincha:P|Santa Elena:SE|' +
    'Santo Domingo de los Tsáchilas:SD|Sucumbíos:U|Tungurahua:T|Zamora Chinchipe:Z',
  PE:
    'Amazonas:AMA|Áncash:ANC|Apurímac:APU|Arequipa:ARE|Ayacucho:AYA|Cajamarca:CAJ|Callao:CAL|Cusco:CUS:Cuzco|' +
    'Huancavelica:HUV|Huánuco:HUC|Ica:ICA|Junín:JUN|La Libertad:LAL|Lambayeque:LAM|Lima:LIM:LMA:Lima Metropolitana|Loreto:LOR|' +
    'Madre de Dios:MDD|Moquegua:MOQ|Pasco:PAS|Piura:PIU|Puno:PUN|San Martín:SAM|Tacna:TAC|Tumbes:TUM|Ucayali:UCA',
  BO: 'Beni:B|Chuquisaca:H|Cochabamba:C|La Paz:L|Oruro:O|Pando:N|Potosí:P|Santa Cruz:S|Tarija:T',
  CL:
    'Antofagasta:AN|Arica y Parinacota:AP|Atacama:AT|Aysén:AI:Aisén:Aysén del General Carlos Ibáñez del Campo|Biobío:BI|' +
    "Coquimbo:CO|La Araucanía:AR|Los Lagos:LL|Los Ríos:LR|Magallanes:MA:Magallanes y de la Antártica Chilena|Maule:ML|Ñuble:NB|O'Higgins:LI:Libertador General Bernardo O'Higgins|" +
    'Región Metropolitana:RM:Metropolitana de Santiago:Santiago|Tarapacá:TA|Valparaíso:VS',
  AR:
    'CABA:C:Ciudad de Buenos Aires:Capital Federal|Buenos Aires:B|Catamarca:K|Chaco:H|Chubut:U|Córdoba:X|Corrientes:W|Entre Ríos:E|Formosa:P|Jujuy:Y|' +
    'La Pampa:L|La Rioja:F|Mendoza:M|Misiones:N|Neuquén:Q|Río Negro:R|Salta:A|San Juan:J|San Luis:D|Santa Cruz:Z|Santa Fe:S|' +
    'Santiago del Estero:G|Tierra del Fuego:V:Tierra del Fuego, Antártida e Islas del Atlántico Sur|Tucumán:T',
  UY:
    'Artigas:AR|Canelones:CA|Cerro Largo:CL|Colonia:CO|Durazno:DU|Flores:FS|Florida:FD|Lavalleja:LA|Maldonado:MA|Montevideo:MO|' +
    'Paysandú:PA|Río Negro:RN|Rivera:RV|Rocha:RO|Salto:SA|San José:SJ|Soriano:SO|Tacuarembó:TA|Treinta y Tres:TT',
  PY:
    'Alto Paraguay:16|Alto Paraná:10|Amambay:13|Asunción:ASU|Boquerón:19|Caaguazú:5|Caazapá:6|Canindeyú:14|Central:11|' +
    'Concepción:1|Cordillera:3|Guairá:4|Itapúa:7|Misiones:8|Ñeembucú:12|Paraguarí:9|Presidente Hayes:15|San Pedro:2',
  AU: 'ACT:ACT|NSW:NSW|NT:NT|QLD:QLD|SA:SA|TAS:TAS|VIC:VIC|WA:WA',
  NZ:
    "Auckland:AUK|Bay of Plenty:BOP|Canterbury:CAN|Chatham Islands:CIT|Gisborne:GIS|Hawke's Bay:HKB|Manawatū-Whanganui:MWT|" +
    'Marlborough:MBH|Nelson:NSN|Northland:NTL|Otago:OTA|Southland:STL|Taranaki:TKI|Tasman:TAS|Waikato:WKO|' +
    'Wellington:WGN:Greater Wellington|West Coast:WTC',
  ES:
    'A Coruña:C|Álava:VI|Albacete:AB|Alicante:A|Almería:AL|Asturias:O|Ávila:AV|Badajoz:BA|Baleares:PM:Illes Balears|Barcelona:B|' +
    'Burgos:BU|Cáceres:CC|Cádiz:CA|Cantabria:S|Castellón:CS|Ceuta:CE|Ciudad Real:CR|Córdoba:CO|Cuenca:CU|Gipuzkoa:SS|Girona:GI|' +
    'Granada:GR|Guadalajara:GU|Huelva:H|Huesca:HU|Jaén:J|La Rioja:LO|Las Palmas:GC|León:LE|Lleida:L|Lugo:LU|Madrid:M|Málaga:MA|' +
    'Melilla:ML|Murcia:MU|Navarra:NA|Ourense:OR|Palencia:P|Pontevedra:PO|Salamanca:SA|Santa Cruz de Tenerife:TF|Segovia:SG|' +
    'Sevilla:SE|Soria:SO|Tarragona:T|Teruel:TE|Toledo:TO|Valencia:V|Valladolid:VA|Bizkaia:BI:Vizcaya|Zamora:ZA|Zaragoza:Z',
  GB: 'England:ENG|Northern Ireland:NIR|Scotland:SCT|Wales:WLS',
  IE:
    'Carlow:CW|Cavan:CN|Clare:CE|Cork:CO|Donegal:DL|Dublin:D|Galway:G|Kerry:KY|Kildare:KE|Kilkenny:KK|Laois:LS|Leitrim:LM|' +
    'Limerick:LK|Longford:LD|Louth:LH|Mayo:MO|Meath:MH|Monaghan:MN|Offaly:OY|Roscommon:RN|Sligo:SO|Tipperary:TA|Waterford:WD|' +
    'Westmeath:WH|Wexford:WX|Wicklow:WW',
  CU:
    'Artemisa:15|Camagüey:09|Ciego de Ávila:08|Cienfuegos:06|Granma:12|Guantánamo:14|Holguín:11|Isla de la Juventud:99|' +
    'La Habana:03|Las Tunas:10|Matanzas:04|Mayabeque:16|Pinar del Río:01|Sancti Spíritus:07|Santiago de Cuba:13|Villa Clara:05',
};

export interface Region {
  /** What an event holds: "BC", "Antioquia". */
  id: string;
  /** "Baja California", "Antioquia" */
  name: string;
  iso: string;
  others: string[];
}

const ready = new Map<CountryCode, Region[]>();

/** In alphabetical order. */
export function regionsOf(country: CountryCode): Region[] {
  let list = ready.get(country);
  if (!list) {
    list =
      country === 'US'
        ? Object.entries(STATES).map(([id, { name }]) => ({ id, name, iso: id, others: id === 'CA' ? ['Calif'] : [] }))
        : (LISTS[country] ?? '').split('|').filter(Boolean).map((line) => {
            const [id, iso, ...others] = line.split(':');
            return { id, name: COUNTRIES[country].codes?.[id] ?? id, iso, others };
          });
    list.sort((a, b) => a.name.localeCompare(b.name, 'es'));
    ready.set(country, list);
  }
  return list;
}

/** Maps write "Provincia de Alajuela" and "Departamento de Cortés". */
const KIND = /^(?:provincia|departamento|region|estado|state|province|county)-(?:autonoma-)?(?:(?:del?|of)-)?/;

/** The id of a region written in any usual way. Null when the country has none like it. */
export function regionOf(country: CountryCode, text: string): string | null {
  const key = slugBase(text);
  if (!key) return null;
  const find = (wanted: string) =>
    regionsOf(country).find((r) => [r.id, r.name, ...r.others].some((x) => slugBase(x) === wanted))?.id;
  return find(key) ?? find(key.replace(KIND, '')) ?? null;
}

/** The region with an ISO 3166-2 code such as "MX-BCN". */
export function regionOfIso(country: CountryCode, code: string): string | null {
  const iso = code.replace(/^[A-Z]{2}-/, '');
  return regionsOf(country).find((r) => r.iso === iso || r.others.includes(iso))?.id ?? null;
}
