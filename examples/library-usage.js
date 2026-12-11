// Use GeoLeads from your own code:  npm install geoleads
const { scrape, exportLeads } = require('geoleads');

(async () => {
  const leads = await scrape('dentists in Jaipur', {
    limit: 20,
    filters: { website: false, minRating: 4 }, // no website, rated 4+
    score: 'web-design',
    onLead: (lead) => console.log(`${lead.score}  ${lead.name}  ${lead.phoneIntl}`),
  });

  await exportLeads(leads, 'dentists.xlsx');
  console.log(`Saved ${leads.length} leads`);
})();
