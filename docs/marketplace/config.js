// Conexión del marketplace con SU base (proyecto de Supabase "marketplace-autos"),
// separada de la del gestor. `key` es la clave PÚBLICA: está pensada para verse.
// Lo que protege los datos son las reglas de la base. La clave secreta no va nunca acá.
window.MARKET_CONFIG = {
  url: 'https://esefdlwwfqqbzwbxbsya.supabase.co',
  key: 'sb_publishable_XhHV2XOFwybnWhlX06lDpg_uQNmaEhg',
};
