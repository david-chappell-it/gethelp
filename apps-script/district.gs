// House district lookup for the Get Help form.
// Same method as the priority poll: geocode with UGRC, then ask which
// House district contains that point.
//
// Needs two Script Properties (Project Settings > Script Properties):
//   UGRC_API_KEY  - the key from the priority poll
//   UGRC_REFERER  - the site the key was made for, e.g. https://davidforutah.com

var UGRC_BASE = 'https://api.mapserv.utah.gov/api/v1';
var HOUSE_TABLE = 'political.house_districts_2022_to_2032';

// Returns { status: 'found' | 'not_found' | 'ambiguous' | 'unavailable', district: number|null }
function lookupHouseDistrict(street, zip) {
  var props = PropertiesService.getScriptProperties();
  var key = props.getProperty('UGRC_API_KEY');
  var referer = props.getProperty('UGRC_REFERER');
  if (!key || !street || !/^\d{5}$/.test(String(zip || ''))) {
    return { status: key ? 'not_found' : 'unavailable', district: null };
  }
  var opts = { muteHttpExceptions: true, headers: { Referer: referer || '' } };

  try {
    var g = UrlFetchApp.fetch(UGRC_BASE + '/geocode/' + encodeURIComponent(street) + '/' +
      encodeURIComponent(zip) + '?acceptScore=85&suggest=5&apikey=' + encodeURIComponent(key), opts);
    if (g.getResponseCode() === 404) return { status: 'not_found', district: null };
    if (g.getResponseCode() !== 200) return { status: 'unavailable', district: null };
    var top = JSON.parse(g.getContentText()).result;
    if (!top || !top.location) return { status: 'not_found', district: null };

    // best match plus any candidate that scored just as well
    var pts = [top].concat(top.candidates || []).filter(function (c) {
      return c.location && (c.score == null || c.score >= top.score);
    });

    var found = [];
    for (var i = 0; i < pts.length; i++) {
      var pt = { x: pts[i].location.x, y: pts[i].location.y, spatialReference: { wkid: 26912 } };
      var s = UrlFetchApp.fetch(UGRC_BASE + '/search/' + HOUSE_TABLE + '/dist?geometry=' +
        encodeURIComponent('point:' + JSON.stringify(pt)) + '&apikey=' + encodeURIComponent(key), opts);
      if (s.getResponseCode() !== 200) return { status: 'unavailable', district: null };
      var rows = JSON.parse(s.getContentText()).result || [];
      rows.forEach(function (r) {
        var d = Number((r.attributes || {}).dist);
        if (d && found.indexOf(d) === -1) found.push(d);
      });
    }
    if (found.length === 1) return { status: 'found', district: found[0] };
    if (found.length > 1) return { status: 'ambiguous', district: null };
    return { status: 'not_found', district: null };
  } catch (err) {
    return { status: 'unavailable', district: null };
  }
}

// Run this once from the editor to test your key. Check the log.
function testDistrictLookup() {
  Logger.log(lookupHouseDistrict('445 W Center St', '84601'));
}
