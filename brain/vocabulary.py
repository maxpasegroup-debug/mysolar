"""Shared domain vocabulary. These features express synonyms, never actions or permissions."""
# English, Malayalam and common Latin spellings share a feature. Keep original
# tokens too, since a request for a quote and a quotation report differ.
GROUPS = """
hello hey hi hai hii namaskaram നമസ്കാരം ഹായ്
thank thanks നന്ദി nanni
company firm business organisation organization കമ്പനി സ്ഥാപനം ബിസിനസ്
solar rooftop സൗരോർജം സൗരോർജ്ജം സോളാർ
panels panel module modules pv photovoltaic പാനൽ പാനലുകൾ
inverter inverters invertor ഇൻവെർട്ടർ ഇൻവേർട്ടർ
battery batteries storage store backup ബാറ്ററി ബാറ്ററികൾ ബാക്കപ്പ്
capacity size sizing sized dimension വലിപ്പം ശേഷി
terrace roof roofs മേൽക്കൂര ടെറസ്
shaded shading shade shadow shadows നിഴൽ
grid hybrid offgrid ongrid gridtie ഗ്രിഡ് ഹൈബ്രിഡ്
produce produces produced producing yield generate generates generation production output ഉത്പാദനം ഉൽപ്പാദനം
meter metering meters മീറ്റർ മീറ്ററിംഗ്
install installation installed installing commissioning handover ഇൻസ്റ്റലേഷൻ സ്ഥാപിക്കാൻ
cost costs costing price prices pricing paisa വില ചെലവ് തുക
warranty warranties guarantee വാറന്റി വാറണ്ടി ഗ്യാരണ്ടി
compare comparing comparison comparisons differences താരതമ്യം
loan loans subsidy subsidies financing lender വായ്പ ലോൺ സബ്സിഡി
maintenance maintain cleaning clean servicing പരിപാലനം വൃത്തിയാക്കാൻ
catalog catalogue marketplace browse search brand models model കാറ്റലോഗ്
orders order ഓർഡർ ഓർഡറുകൾ
shipment shipped shipping tracking track delivery delivered ഡെലിവറി
dealer dealers distributor distributors vendor vendors supplier suppliers ഡീലർ വിതരണക്കാരൻ
complaint complaints complain dispute പരാതി പരാതികൾ
login password signin പാസ്‌വേഡ് ലോഗിൻ
quotes quotation quotations quote proposal proposals ക്വട്ടേഷൻ ക്വട്ടേഷനുകൾ
register registration signup onboarding setup രജിസ്ട്രേഷൻ
growth grow strategy marketing increase improve വളർച്ച
write compose draft prepare തയ്യാറാക്കുക
clients client customers customer contacts ഉപഭോക്താക്കൾ കസ്റ്റമർ കസ്റ്റമേഴ്സ്
goal goals target targets ലക്ഷ്യം ടാർഗറ്റ്
dashboard summary overview snapshot pulse health ഡാഷ്ബോർഡ്
reminder reminders automation automations autopilot automated automatic ഓട്ടോമേഷൻ റിമൈൻഡർ
priority priorities urgent attention prioritise prioritize പ്രാധാന്യം
sales sale sold revenue turnover വിൽപ്പന വിൽപന സെയിൽസ്
lead leads ലീഡ് ലീഡുകൾ
enquiry enquiries inquiry inquiries അന്വേഷണങ്ങൾ എൻക്വയറി
expire expiring expiry expired validity കാലാവധി
project projects പ്രോജക്ട് പദ്ധതികൾ
delay delayed delays slippage behind late വൈകിയ വൈകുന്നു വൈകി
team staff worker workers workforce employee employees manpower ജീവനക്കാർ ടീം
payment payments collections collection receivables receivable invoice invoices due unpaid പിരിവ് പിരിച്ചെടുക്ക ഇൻവോയ്സ്
stock stocks inventory procurement purchase purchases purchasing reorder സ്റ്റോക്ക് വാങ്ങൽ
tickets ticket service സർവീസ് സേവനം
efficient efficiency efficiencies കാര്യക്ഷമത എഫിഷ്യൻസി
temperature coefficient heat hotter choodu ചൂട് താപനില
bifacial monofacial albedo ബൈഫേഷ്യൽ
microinverter microinverters string micro മൈക്രോ സ്ട്രിങ്
clipping saturation plateau oversizing ക്ലിപ്പിങ്
tilt azimuth angle angles orientation direction facing ദിശ ചെരിവ് ചരിവ് കോൺ
degradation ageing deterioration ഡീഗ്രഡേഷൻ
monitoring offline syncing logger റീഡിങ് റീഡിംഗ് മോണിറ്ററിംഗ് മോണിറ്ററിങ് മോണിറ്റർ
consumption ഉപഭോഗം ഉപയോഗം
""".strip().splitlines()

SYNONYM = {word: group.split()[0] for group in GROUPS for word in group.split()}

# A Malayalam case or plural suffix often attaches directly to a noun.
# Keep longer, specific stems ahead of shorter matches.
STEMS = sorted(((word, group) for word, group in SYNONYM.items()
                if word[0] >= "ഀ" and len(word) >= 3), key=lambda item: -len(item[0]))


def concept(word):
    if word in SYNONYM:
        return SYNONYM[word]
    if word[0] >= "ഀ":
        for stem, group in STEMS:
            if word.startswith(stem.rstrip("്")):
                return group
    return None
