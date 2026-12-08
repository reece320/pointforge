"""Library curation, December 2026: model-number names, document links and new devices.

Run from the repository root:  python scripts/curate_library.py
Edits library/base.json in place and is idempotent (safe to run twice).

Every register added here was read from the manufacturer's own document (linked on the
device as 'Modbus register document'); every address is built by the engine, never typed.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path
from urllib.parse import quote_plus

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

from pointforge.domain import address as A  # noqa: E402
from pointforge.domain import conventions as C  # noqa: E402
from pointforge.library.build import BASE, public_copy  # noqa: E402

# --------------------------------------------------------------------------- names
# id -> (manufacturer, name). Names lead with the model number(s) printed on the product;
# the app shows "<manufacturer> <name>".
NAMES: dict[str, tuple[str, str]] = {
    "abb-ach550-vsd": ("ABB", "ACH550 drive"),
    "abb-ach580-vsd": ("ABB", "ACH580 drive"),
    "abb-acs580-acq580-vsd": ("ABB", "ACS580 / ACQ580 drive"),
    "abb-b21-meter": ("ABB", "B21 energy meter (Modbus RTU)"),
    "abb-b23-b24-meter": ("ABB", "B23 / B24 energy meter (Modbus RTU)"),
    "abb-d11-d13-meter": ("ABB", "D11 / D13 energy meter"),
    "abb-fsca-01-modbus-adapter": ("ABB", "FSCA-01 RS-485 Modbus adapter"),
    "abb-m2m-network-analyser": ("ABB", "M2M network analyser"),
    "accuenergy-acuvim-ii": ("Accuenergy", "Acuvim II power meter"),
    "actronair-icamib-mod": ("ActronAir", "ICAMIB-MOD (split ducted, AMIB board)"),
    "actronair-icuno-mod": ("ActronAir", "ICUNO-MOD (packaged, UNO board)"),
    "actronair-mgw-modcs": ("ActronAir", "MGW-MODCS (ECOFLEX mini VRF)"),
    "aerco-c-more-boiler": ("AERCO", "C-More boiler controller"),
    "aermec-moducontrol-bms": ("Aermec", "Moducontrol chillers / heat pumps (ANL, ANLI, NRK…)"),
    "aermec-pco5-bms": ("Aermec", "NRL etc. with Carel pCO5"),
    "apc-smart-ups-srt-smt": ("APC", "Smart-UPS SRT / SMT / SMX (network card)"),
    "bacharach-mgs-400": ("Bacharach", "MGS-410 / 450 / 460 gas detector"),
    "belimo-2-way-epiv-v4": ("Belimo", "EPIV 2-way pressure-independent valve (V4.2)"),
    "belimo-energy-valve": ("Belimo", "Energy Valve V4 (EV..R2+BAC)"),
    "belimo-energy-valve-v3": ("Belimo", "Energy Valve V3 (EV..R+BAC / R3+BAC)"),
    "belimo-pr-actuator": ("Belimo", "PR..A-BAC butterfly valve actuator"),
    "belimo-thermal-energy-meter": ("Belimo", "Thermal Energy Meter 22PEM (V4)"),
    "belimo-vav-compact": ("Belimo", "VAV-Compact ..MOD (LMV / NMV / SMV-D3-MOD)"),
    "carel-heatersteam-humisteam": ("Carel", "heaterSteam / humiSteam (c.pHC)"),
    "carlo-gavazzi-em100-et100": ("Carlo Gavazzi", "EM100 / ET100 series (EM111, EM112…)"),
    "carlo-gavazzi-em111-meter": ("Carlo Gavazzi", "EM111 energy meter"),
    "carlo-gavazzi-em210-meter": ("Carlo Gavazzi", "EM210 energy meter"),
    "carlo-gavazzi-em24-ethernet": ("Carlo Gavazzi", "EM24 E1 (Ethernet, Modbus TCP)"),
    "carlo-gavazzi-em24-meter": ("Carlo Gavazzi", "EM24-DIN energy analyser"),
    "carlo-gavazzi-em330-em340": ("Carlo Gavazzi", "EM330 / EM340 energy meter"),
    "carlo-gavazzi-wm30-wm40": ("Carlo Gavazzi", "WM30 / WM40 power analyser"),
    "carrier-23xrv-pic6": ("Carrier", "23XRV centrifugal chiller (PIC6)"),
    "carrier-30rqm-pic6-1": ("Carrier", "30RQM modular heat pump (PIC6.1)"),
    "climaveneta-w3000": ("Climaveneta / Mitsubishi Electric Hydronics", "W3000 chiller controller"),
    "condair-rs-el-gs": ("Condair", "RS / EL / GS II humidifier"),
    "daikin-vrv-dta116a51": ("Daikin", "VRV DTA116A51 DIII-NET Modbus adaptor"),
    "intesis-dk-rc-mbs-1-daikin-vrv": ("Daikin", "VRV / SkyAir via Intesis INMBSDAI001R000 (DK-RC-MBS-1)"),
    "intesis-inmbsdai001i000-daikin": ("Daikin", "domestic split via Intesis INMBSDAI001I000"),
    "daikin-ewad-microtech-iii-eu": ("Daikin (EU range)", "EWAD / EWYD chiller (MicroTech III)"),
    "daikin-magnitude-wme-c": ("Daikin Applied", "Magnitude WME-C centrifugal chiller"),
    "daikin-microtech-applied-air": ("Daikin Applied", "Rebel / applied air (MicroTech 4)"),
    "daikin-microtech-chiller": ("Daikin Applied", "EWWD / EWWH VZ chiller (MicroTech)"),
    "daikin-microtech-ed15121": ("Daikin Applied", "MicroTech III / 4 chiller controller"),
    "danfoss-gd-gas-detector": ("Danfoss", "GDA / GDC / GDHC / GDHF / GDH gas detector"),
    "danfoss-hvac-vsd": ("Danfoss", "VLT HVAC Drive FC 102"),
    "danfoss-ic7-vsd-os7mr": ("Danfoss", "iC7 drive with OS7MR Modbus RTU option"),
    "danfoss-vlt-6000-vsd": ("Danfoss", "VLT 6000 HVAC drive"),
    "vacon-100-flow-vsd": ("Danfoss Vacon", "Vacon 100 FLOW / 100 HVAC drive"),
    "dse-generator-controller": ("Deep Sea Electronics", "DSE7310 / DSE7320 / DSE8610 genset controller"),
    "drager-regard-3900-modbus-gw": ("Dräger", "REGARD 3900 / 3910 via Modbus gateway"),
    "dunham-bush-centrifugal": ("Dunham-Bush", "centrifugal chiller (Modbus interface)"),
    "dwyer-msx-magnesense": ("Dwyer", "MSX Magnesense differential pressure transmitter"),
    "dwyer-honeywell-gstc-co-no2": ("Dwyer", "GSTC CO / NO2 transmitter"),
    "e-e-ee160-rh-t": ("E+E Elektronik", "EE160 humidity / temperature transmitter"),
    "e-e-ee210-rh-t": ("E+E Elektronik", "EE210 humidity / temperature transmitter"),
    "eastron-sdm230-sdm120-meter": ("Eastron", "SDM230 / SDM120 energy meter"),
    "eastron-sdm630-meter": ("Eastron", "SDM630 energy meter (core points)"),
    "eastron-sdm630mct-meter": ("Eastron", "SDM630MCT energy meter"),
    "eastron-sdm72d-m": ("Eastron", "SDM72D-M energy meter"),
    "eaton-ups-indgw-card": ("Eaton", "93PM / 93E / 9355 / 9395 UPS (INDGW card)"),
    "ebm-papst-ec-fans": ("ebm-papst", "EC fan, MODBUS-RTU (core points)"),
    "ebm-papst-modbus-v6-6-4": ("ebm-papst", "EC fan, MODBUS V6 parameter set"),
    "ec-fans-ebm-papst-full-map": ("ebm-papst", "EC fan, MODBUS-RTU (extended map)"),
    "edmi-atlas-via-sbs-modbus-duo": ("EDMI", "Atlas Mk7 / Mk10 via SBS Modbus Duo"),
    "eh-promag-400-w400-modbus": ("Endress+Hauser", "Proline Promag 400 / W 400 (Modbus RS485)"),
    "fantech-ec-type-1": ("Fantech", "EC fan Type 1 (INST-ECMODBUST1)"),
    "finder-7m-24-7m-38-meter": ("Finder", "7M.24 / 7M.38 energy meter"),
    "fujitsu-uty-vmsx": ("Fujitsu General", "UTY-VMSX Modbus converter"),
    "intesis-fj-ac-mbs-16-fujitsu": ("Fujitsu General", "VRF via Intesis INMBSFGL016O000 (FJ-AC-MBS-16)"),
    "intesis-inmbsfgl001r000-fujitsu": ("Fujitsu General", "split / VRF via Intesis INMBSFGL001R000"),
    "fujitsu-rooftop-multipower": ("Fujitsu General", "Multipower rooftop package"),
    "gda-4022-2ch-gas-controller": ("Gas Detection Australia", "GDA 4022 2-channel gas controller"),
    "gda-4288-8ch-gas-controller": ("Gas Detection Australia", "GDA 4288 8-channel gas controller"),
    "greystone-cdd3b-duct-modbus": ("Greystone", "CDD3B2 duct CO2 / RH / T"),
    "greystone-cdd3b-space-modbus": ("Greystone", "CDD3B1 room CO2 / RH / T"),
    "grundfos-e-pump-cim200": ("Grundfos", "E-pumps (TPE, CRE, MAGNA3…) with CIM 200"),
    "grundfos-hydro-mpc-booster": ("Grundfos", "Hydro MPC / Hydro Multi-E with CIM/CIU 200"),
    "intesis-hitachi-inmbshit001": ("Hitachi", "Set Free / Utopia via Intesis INMBSHIT001R000"),
    "honeywell-e3point": ("Honeywell", "E3Point CO / NO2 monitor"),
    "honeywell-sensepoint-xcl-xcd": ("Honeywell", "Sensepoint XCL / XRL / XCD gas detector"),
    "honeywell-touchpoint-plus": ("Honeywell", "Touchpoint Plus gas controller"),
    "infinitum-aircore-ec": ("Infinitum", "Aircore EC / EC+ motor"),
    "optidrive-vsd": ("Invertek", "Optidrive Eco (ODV-3) drive"),
    "janitza-umg-103": ("Janitza", "UMG 103 energy analyser"),
    "janitza-umg-509-pro-512-pro": ("Janitza", "UMG 509-PRO / UMG 512-PRO"),
    "janitza-umg-605-pro": ("Janitza", "UMG 605-PRO"),
    "janitza-umg-96-pa": ("Janitza", "UMG 96-PA"),
    "janitza-umg-96-s2": ("Janitza", "UMG 96-S2"),
    "janitza-umg-96rm": ("Janitza", "UMG 96RM"),
    "kamstrup-multical-403-603": ("Kamstrup", "MULTICAL 403 / 603 thermal energy meter"),
    "landis-gyr-t550-wzu-485e-mod": ("Landis+Gyr", "Ultraheat T550 with WZU-485E-MOD"),
    "intesis-lg-rc-mbs-1-lg": ("LG", "split via Intesis INMBSLGE001R000 (LG-RC-MBS-1)"),
    "lg-pmbusb00a-modbus-gateway": ("LG", "PMBUSB00A Modbus gateway (Multi V)"),
    "lovato-dme-energy-meter": ("Lovato Electric", "DMED310T2 / DMED320 / DMED330"),
    "lovato-dmg-analyser": ("Lovato Electric", "DMG7000 / 7500 / 8000 / 9000 analyser"),
    "intesis-midea-md-ac-mbs": ("Midea", "splits via Intesis INMBSMID (MD-AC-MBS)"),
    "intesis-ecodan-in485mit001a000": ("Mitsubishi Electric", "Ecodan via Intesis IN485MIT001A000"),
    "intesis-me-ac-mbs-1-mitsubishi": ("Mitsubishi Electric", "Mr Slim / City Multi via Intesis INMBSMIT (ME-AC-MBS-1)"),
    "melcobems-mini-a1m-ata": ("Mitsubishi Electric", "City Multi / Mr Slim via MelcoBEMS MINI (A1M)"),
    "mitsubishi-fr-f800-vsd": ("Mitsubishi Electric", "FR-F800 drive"),
    "mitsubishi-melcobems-mini-atw": ("Mitsubishi Electric", "CAHV / CRHV / QAHV / EAHV via MelcoBEMS MINI"),
    "intesis-inmbsmhi001r000-mhi": ("Mitsubishi Heavy Industries", "splits via Intesis INMBSMHI001R000"),
    "intesis-mh-ac-mbs-128-mhi-kx": ("Mitsubishi Heavy Industries", "KX VRF via Intesis MH-AC-MBS-48 / -128"),
    "moxa-e1200-series": ("MOXA", "ioLogik E1210 (16 DI)"),
    "moxa-e1211-series": ("MOXA", "ioLogik E1211 (16 DO)"),
    "nicotra-gebhardt-eke05": ("Nicotra Gebhardt", "EKE05-00 EC controller"),
    "onicon-f-3100-mod-mag": ("ONICON", "F-3100 magnetic flow meter (-MOD)"),
    "onicon-f-4600-ultrasonic": ("ONICON", "F-4600 ultrasonic flow meter"),
    "onicon-system-10-btu": ("ONICON", "System-10 BTU meter (Modbus)"),
    "intesis-panasonic-inmbspan001": ("Panasonic", "Etherea / splits via Intesis INMBSPAN001I100"),
    "phoenix-contact-empro": ("Phoenix Contact", "EMpro EEM-MA energy meter"),
    "rayleigh-ri-78-80-c-kwh": ("Rayleigh Instruments", "RI-78-80-C kWh meter"),
    "rayleigh-ri-d140-meter": ("Rayleigh Instruments", "RI-D140"),
    "rayleigh-ri-d250-meter": ("Rayleigh Instruments", "RI-D250"),
    "rayleigh-ri-d35-1ph-meter": ("Rayleigh Instruments", "RI-D35-100-C"),
    "rayleigh-ri-d360-multi-ch": ("Rayleigh Instruments", "RI-D360 multi-channel"),
    "rayleigh-ri-d380": ("Rayleigh Instruments", "RI-D380 easywire quad"),
    "rayleigh-ri-d440-meter": ("Rayleigh Instruments", "RI-D440"),
    "rayleigh-ri-d440r-meter": ("Rayleigh Instruments", "RI-D440R"),
    "rayleigh-ri-d461r-dual": ("Rayleigh Instruments", "RI-D461R Dual Connect"),
    "rayleigh-ri-d480": ("Rayleigh Instruments", "RI-D480 easywire quad"),
    "rayleigh-ri-f100": ("Rayleigh Instruments", "RI-F100"),
    "rayleigh-ri-f384": ("Rayleigh Instruments", "RI-F384-G"),
    "rayleigh-ri-f385": ("Rayleigh Instruments", "RI-F385-G"),
    "rayleigh-ri-f400": ("Rayleigh Instruments", "RI-F400 easywire"),
    "rayleigh-ri-f500-f550": ("Rayleigh Instruments", "RI-F500 / RI-F550"),
    "ri-d150-g-c": ("Rayleigh Instruments", "RI-D150-G-C"),
    "ri-d175ct-c": ("Rayleigh Instruments", "RI-D175CT-C"),
    "ri-d240-g-c": ("Rayleigh Instruments", "RI-D240-G-C"),
    "ri-d340-g-c": ("Rayleigh Instruments", "RI-D340-G-C easywire"),
    "ri-d70-c": ("Rayleigh Instruments", "RI-D70-C"),
    "raypak-b6000-boiler": ("Raypak (Rheem AU)", "B6000 boiler (T-3 Modbus interface)"),
    "ec-fans-rosenberg": ("Rosenberg", "EC fan with integrated electronics (BA604 map)"),
    "rosenberg-ba601-ec": ("Rosenberg", "EC fan, motor size 4 & 5 (BA601 map)"),
    "intesis-samsung-inmbssam001": ("Samsung", "splits via Intesis INMBSSAM001R000"),
    "samsung-mim-b19n-dvm": ("Samsung", "DVM S via MIM-B19N interface"),
    "satec-em133": ("SATEC", "EM133"),
    "satec-pm130-plus-meter": ("SATEC", "PM130 PLUS (PM130P / E / EH)"),
    "satec-pm135-meter": ("SATEC", "PM135"),
    "satec-pm180-meter": ("SATEC", "PM180 / PM175"),
    "schneider-atv212-vsd": ("Schneider Electric", "Altivar 212 drive"),
    "schneider-atv630-vsd": ("Schneider Electric", "Altivar Process ATV630 / ATV650"),
    "schneider-pm5000-meter": ("Schneider Electric", "PowerLogic PM5100 / PM5300 / PM5500 (core points)"),
    "telemechanique-altivar-61-vsd": ("Schneider Electric (Telemecanique)", "Altivar 61 drive"),
    "iem3000-series-schneider-meter": ("Schneider Electric", "Acti9 iEM3150 / 3250 / 3350 series"),
    "schneider-cm4000-monitor": ("Schneider Electric", "PowerLogic CM3000 / CM4000"),
    "schneider-iem3400-3500-meter": ("Schneider Electric", "Acti9 iEM3400 / iEM3500 series"),
    "schneider-ion7650-meter": ("Schneider Electric", "PowerLogic ION7550 / ION7650"),
    "schneider-pm2100-pm2200-meter": ("Schneider Electric", "EasyLogic PM2100 / PM2200 / EM6400NG"),
    "schneider-pm3250-pm3255-meter": ("Schneider Electric", "PowerLogic PM3250 / PM3255"),
    "schneider-pm5300-alc-sheet": ("Schneider Electric", "PowerLogic PM5100 / PM5300 (BMS point set, Modbus TCP)"),
    "schneider-pm700-meter": ("Schneider Electric", "PowerLogic PM200 / PM700 / PM710 / PM750"),
    "schneider-pm8000-meter": ("Schneider Electric", "PowerLogic PM8240 / PM8244 / PM8210"),
    "schneider-powertag-via-gateway": ("Schneider Electric", "PowerTag via EcoStruxure Panel Server"),
    "sentera-ecmf8-controller": ("Sentera", "ECMF8 EC fan controller"),
    "sentera-spvl8-ec-ctrl": ("Sentera", "SPVL8-010-EP EC fan controller"),
    "siemens-7kt-pac1600": ("Siemens", "7KT PAC1600 (7KT1682)"),
    "siemens-g120p-vsd": ("Siemens", "SINAMICS G120P (CU230P-2)"),
    "siemens-mag-6000-modbus": ("Siemens", "SITRANS F M MAG 6000 (Modbus module)"),
    "siemens-pac2200-meter": ("Siemens", "SENTRON PAC2200"),
    "siemens-pac3100-meter": ("Siemens", "SENTRON PAC3100"),
    "siemens-pac3200-meter": ("Siemens", "SENTRON PAC3200"),
    "siemens-pac4200-meter": ("Siemens", "SENTRON PAC4200"),
    "siemens-wzu-485d": ("Siemens", "UH50 / T550 with WZU-485D"),
    "socomec-countis-e23-e24": ("Socomec", "COUNTIS E23 / E24"),
    "socomec-countis-p44": ("Socomec", "COUNTIS P44"),
    "socomec-diris-a40-meter": ("Socomec", "DIRIS A40 / A41"),
    "socomec-diris-digiware": ("Socomec", "DIRIS Digiware (D-40 / D-50)"),
    "swegon-silver-c-ec-fan": ("Swegon", "GOLD / SILVER C fan motor control"),
    "systemair-access": ("Systemair", "AHU with Access controller"),
    "systemair-access-5": ("Systemair", "AHU with Access 5 controller"),
    "systemair-ec-vent": ("Systemair", "EC-Vent fan speed controller"),
    "temperzone-uc7": ("Temperzone", "UC7 unit controller"),
    "temperzone-uc8": ("Temperzone", "UC8 unit controller"),
    "toshiba-vf-as3-vsd": ("Toshiba", "VF-AS3 drive"),
    "intesis-toshiba-inmbstos001": ("Toshiba", "VRF / Digital via Intesis INMBSTOS001R000"),
    "trane-agility-symbio-800": ("Trane", "Agility HDWA / HDDA (Symbio 800)"),
    "trane-rtac-symbio-800": ("Trane", "RTAC (Symbio 800)"),
    "trane-rtaf-chiller-symbio": ("Trane", "Sintesis RTAF (Symbio 800)"),
    "vaisala-gmw90-gmw95": ("Vaisala", "GMW95 CO2 / RH / T (GMW90 series)"),
    "vaisala-hmd65-duct-rh-t": ("Vaisala", "HMD65 duct RH / T"),
    "vaisala-hmw90-hmw95": ("Vaisala", "HMW95 room RH / T (HMW90 series)"),
    "vertiv-coolloop-screw-icom3": ("Vertiv", "Liebert CoolLoop screw chiller (iCOM3)"),
    "vertiv-liebert-icom-crac": ("Vertiv", "Liebert DS / CW / DSE (iCOM) via IntelliSlot"),
    "vertiv-liebert-ups": ("Vertiv", "Liebert UPS via IntelliSlot card"),
    "vts-ventus-ec-drives": ("VTS", "VENTUS EC drives (SR / SNMU)"),
    "vts-volcano-ec-hmi": ("VTS", "VOLCANO EC (HMI-VOLCANO EC)"),
    "wilo-cif-modbus-rtu": ("Wilo", "Stratos MAXO / GIGA2.0 with CIF Modbus RTU"),
    "lowara-hydrovar-hvl": ("Xylem (Lowara)", "Hydrovar HVL pump drive"),
    "yaskawa-hv600-vsd": ("Yaskawa", "HV600 drive"),
    "york-yk-optiview-e-link": ("York / JCI", "YK / YT / YS / YR (OptiView) via E-Link"),
    "york-ylaa-ylua": ("York / JCI", "YLAA / YLUA scroll chiller"),
    "york-yvag-inverter-chiller": ("York / JCI", "YVAG inverter chiller"),
    "zener-msc-3-vsd": ("Zener", "MSC-3 drive (older firmware register map)"),
    "zener-msc-3-vsd-new-version": ("Zener", "MSC-3 drive (newer firmware register map)"),
    "za-ecblue-basic-modbus-e311": ("Ziehl-Abegg", "ECblue BASIC-MODBUS (motor sizes B090 / D116 / G152)"),
    "za-ecblue-modbus-e076": ("Ziehl-Abegg", "ECblue, earlier generation (motor sizes O072 / B090)"),
    "za-fcontrol-icontrol-basic": ("Ziehl-Abegg", "Fcontrol / Icontrol Basic inverter (with AM-MODBUS)"),
}

# One-line explanations where two library entries look alike.
DISAMBIGUATE: dict[str, str] = {
    "za-ecblue-basic-modbus-e311": "Which Ziehl-Abegg entry? This one is the current ECblue BASIC-MODBUS motor ('MB' on the rating plate, Modbus built in). It adds vibration, lifetime and air-flow registers. The earlier ECblue (O072 / B090) and the Fcontrol / Icontrol inverters are separate entries: the shared registers have the same numbers, but the extra registers differ.",
    "za-ecblue-modbus-e076": "Which Ziehl-Abegg entry? This one is the earlier ECblue generation (motor sizes O072 500 W and B090) with on-board MODBUS, or a plain ECblue fitted with the AM-MODBUS module. For the current ECblue BASIC-MODBUS motor use that entry instead.",
    "za-fcontrol-icontrol-basic": "Which Ziehl-Abegg entry? This one is for Fcontrol / Icontrol Basic frequency inverters (and PMblue / AMblue) reached through the AM-MODBUS module: a separate inverter driving a standard motor, not an ECblue EC motor.",
    "ebm-papst-ec-fans": "Which ebm-papst entry? This is the short BMS point set. 'EC fan, MODBUS-RTU (extended map)' has the same addresses plus diagnostics; 'MODBUS V6 parameter set' is for fans built to ebm-papst's newer V6 specification.",
    "ec-fans-ebm-papst-full-map": "Which ebm-papst entry? Same addresses as the core entry, plus status, temperatures, DC-link and comms settings.",
    "ebm-papst-modbus-v6-6-4": "Which ebm-papst entry? Fans documented to the newer 'MODBUS V6' parameter specification. Check the fan's documentation for 'V6' before choosing this over the MODBUS-RTU entries.",
    "eastron-sdm630-meter": "The SDM630MCT entry is the fuller point list for the CT-connected meter. Both use the same register map.",
    "schneider-pm5000-meter": "Core metering points. The 'BMS point set, Modbus TCP' entry is the fuller set used for BMS jobs on the same meters.",
    "zener-msc-3-vsd": "Zener changed the MSC-3 register map in later firmware. Use this entry when points from the newer map read 0 or give exceptions.",
    "zener-msc-3-vsd-new-version": "Zener changed the MSC-3 register map in later firmware. This is the newer map (input registers and discrete inputs).",
}

# --------------------------------------------------------------------------- links
SITES: dict[str, str] = {
    "ABB": "https://new.abb.com/drives", "Accuenergy": "https://www.accuenergy.com", "ActronAir": "https://www.actronair.com.au",
    "AERCO": "https://aerco.com", "Aermec": "https://www.aermec.com", "APC": "https://www.apc.com",
    "Bacharach": "https://www.mybacharach.com", "Belimo": "https://www.belimo.com", "Carel": "https://www.carel.com",
    "Carlo Gavazzi": "https://www.gavazziautomation.com", "Carrier": "https://www.carrier.com",
    "Climaveneta / Mitsubishi Electric Hydronics": "https://www.melcohit.com", "Condair": "https://www.condair.com",
    "Daikin": "https://www.daikin.com.au", "Daikin (EU range)": "https://www.daikin.eu", "Daikin Applied": "https://www.daikinapplied.com",
    "Danfoss": "https://www.danfoss.com", "Danfoss Vacon": "https://www.danfoss.com", "Deep Sea Electronics": "https://www.deepseaelectronics.com",
    "Dräger": "https://www.draeger.com", "Dunham-Bush": "https://www.dunham-bush.com", "Dwyer": "https://www.dwyeromega.com",
    "E+E Elektronik": "https://www.epluse.com", "Eastron": "https://www.eastroneurope.com", "Eaton": "https://www.eaton.com",
    "ebm-papst": "https://www.ebmpapst.com", "Endress+Hauser": "https://www.endress.com", "Fantech": "https://www.fantech.com.au",
    "Finder": "https://www.findernet.com", "Fujitsu General": "https://www.fujitsugeneral.com.au", "Greystone": "https://www.greystoneenergy.com",
    "Grundfos": "https://www.grundfos.com", "Honeywell": "https://www.honeywell.com", "Infinitum": "https://goinfinitum.com",
    "Invertek": "https://www.invertekdrives.com", "Janitza": "https://www.janitza.com", "Kamstrup": "https://www.kamstrup.com",
    "Landis+Gyr": "https://www.landisgyr.com", "Lovato Electric": "https://www.lovatoelectric.com",
    "Mitsubishi Electric": "https://www.mitsubishielectric.com", "MOXA": "https://www.moxa.com",
    "Nicotra Gebhardt": "https://www.nicotra-gebhardt.com", "ONICON": "https://www.onicon.com", "Phoenix Contact": "https://www.phoenixcontact.com",
    "Rosenberg": "https://www.rosenberg-gmbh.com", "SATEC": "https://www.satec-global.com", "Schneider Electric": "https://www.se.com",
    "Schneider Electric (Telemecanique)": "https://www.se.com", "Sentera": "https://www.sentera.eu", "Siemens": "https://www.siemens.com",
    "Socomec": "https://www.socomec.com", "Swegon": "https://www.swegon.com", "Systemair": "https://www.systemair.com",
    "Temperzone": "https://www.temperzone.com", "Trane": "https://www.trane.com", "Vaisala": "https://www.vaisala.com",
    "Vertiv": "https://www.vertiv.com", "VTS": "https://vtsgroup.com", "Wilo": "https://wilo.com", "Xylem (Lowara)": "https://www.lowara.com",
    "Yaskawa": "https://www.yaskawa.com", "York / JCI": "https://www.york.com", "Zener": "https://www.zener.com.au",
    "Ziehl-Abegg": "https://www.ziehl-abegg.com", "Lochinvar": "https://www.lochinvar.com", "CoolAutomation": "https://coolautomation.com",
    "Regin": "https://www.regincontrols.com",
}

# Manufacturer documents found online for specific devices (register maps first).
DOCS: dict[str, list[tuple[str, str]]] = {
    "belimo-vav-compact": [
        ("Modbus register document (VAV, V3.8)", "https://www.belimo.com/mam/general-documents/system_integration/Modbus/belimo_Modbus-Register_VAV_V3_8_en-gb.pdf"),
        ("Datasheet", "https://www.belimo.com/mam/general-documents/datasheets/en-gb/belimo_VAV-Compact-MOD_datasheet_en-gb.pdf")],
    "belimo-pr-actuator": [("Modbus register document (Air/Water, V3.8)", "https://www.belimo.com/mam/general-documents/system_integration/Modbus/belimo_Modbus-Register_AirWater_V3_8_en-gb.pdf")],
    "optidrive-vsd": [
        ("Modbus RTU register map (AN-ODV-3-038)", "https://www.wolfautomation.com/content/invertek-eco-an-odv-3-038-appnote-21.pdf"),
        ("Invertek serial communications support", "https://support.invertekdrives.com/en/serial-communications.html")],
    "za-ecblue-basic-modbus-e311": [
        ("ECblue BASIC-MODBUS manual (manualslib)", "https://manualslib.com/manual/2072180/Ziehl-Abegg-Ecblue-Basic-Modbus.html"),
        ("Ziehl-Abegg bus solutions", "https://www.ziehl-abegg.com/en/product-range/digital-solutions/communication/approved-for-controller/bus-solutions")],
    "za-ecblue-modbus-e076": [("Ziehl-Abegg bus solutions", "https://www.ziehl-abegg.com/en/product-range/digital-solutions/communication/approved-for-controller/bus-solutions")],
    "za-fcontrol-icontrol-basic": [
        ("AM-MODBUS operating instructions", "https://manualmachine.com/ziehlabegg/ammodbusw/22039069-operating-instructions"),
        ("Ziehl-Abegg bus solutions", "https://www.ziehl-abegg.com/en/product-range/digital-solutions/communication/approved-for-controller/bus-solutions")],
    "schneider-se8650": [
        ("SE8650 Modbus integration guide (v5)", "https://media.distributordatasolutions.com/schneider_synd_rework/2024q1/documents/7457b484cb93d063492022c77ff697febf5c21bc.pdf"),
        ("SpaceLogic SE8000 range", "https://www.se.com/ph/en/product-range/62240")],
    "coolautomation-coolmaster-va": [("CoolMaster Modbus integration guide", "https://support.coolautomation.com/hc/en-us/article_attachments/38295683665309"),
                                     ("CoolMaster Modbus setup", "https://support.coolautomation.com/hc/en-us/articles/31843947469213-CoolMaster-Modbus-setup")],
    "lochinvar-knight-armor-modb": [("Modbus and BACnet communication instructions (Rev T)", "https://assets.lochinvar.com/damroot/Original/10014/MODB-I-O_100161545_2000014822_Rev_T_(54850).pdf")],
    "regin-regio-midi": [("Regio Midi variable list (Modbus)", "https://www.regincontrols.com/globalassets/pimmediafiles/documents/regio_midi_variable_list.pdf"),
                         ("RC-C3 product sheet", "https://www.regincontrols.com/globalassets/pimmediafiles/documents/rc_c3_ps10144_en.pdf")],
    "danfoss-novocon": [("NovoCon S / M / L / XL data sheet (Modbus registers p. 47-52)", "https://assets.danfoss.com/documents/356103/AI368140926963en-010107.pdf")],
}


def search_url(manufacturer: str, name: str) -> str:
    return "https://duckduckgo.com/?q=" + quote_plus(f"{manufacturer} {name} Modbus register manual pdf")


def links_for(d: dict) -> list[dict]:
    out = [{"label": lbl, "url": url, "kind": "document"} for lbl, url in DOCS.get(d["id"], [])]
    site = "https://www.intesis.com" if d["id"].startswith("intesis-") else SITES.get(d["manufacturer"])
    if site:
        out.append({"label": "Intesis (HMS) gateway downloads" if "intesis" in site else f"{d['manufacturer']} website", "url": site, "kind": "website"})
    out.append({"label": "Search for the datasheet / Modbus manual", "url": search_url(d["manufacturer"], d["name"]), "kind": "search"})
    return out


# --------------------------------------------------------------------------- point builder
class Dev:
    def __init__(self, transport: str = "rtu"):
        self.points: list[dict] = []
        self.transport = transport
        self.section = ""

    def sec(self, name: str) -> "Dev":
        self.section = name
        return self

    def p(self, name: str, raw: str, style: str, dtype: str, table: str | None = None, *, bit: int | None = None,
          access: str = "R", mult: str = "", units: str = "", notes: str = "", logic: str = "") -> "Dev":
        if table is None and style != "modicon":
            table = {"discrete": "discrete_input", "coil": "coil"}.get(dtype)
        cp = C.point(raw, style, dtype, table, bit)  # type: ignore[arg-type]
        text = A.build(cp, "XX")
        A.round_trip(cp, 1)  # raises if the address does not parse back to the same point
        if access != "R" and not cp.writable:
            access = "R"
        self.points.append({
            "id": f"p{len(self.points) + 1}", "name": name, "section": self.section, "table": cp.table, "offset": cp.offset,
            "dtype": cp.dtype, "bit": cp.bit, "transport": self.transport, "fixed_unit": None, "access": access,
            "mult": mult, "units": units, "notes": notes, "logic": logic, "confidence": "vendor_doc", "status": "draft",
            "issues": [], "blocked": False, "evidence": [], "supplied": text,
        })
        return self


def device(id: str, manufacturer: str, name: str, title: str, category: str, protocol: str, setup: list[str],
           word_order: tuple[str, str, str], dev: Dev) -> dict:
    return {
        "id": id, "register_id": "", "name": name, "title": title, "category": category, "manufacturer": manufacturer,
        "protocol": protocol, "source": "", "status": "draft", "legacy_site_sheet": False, "sheet_status": "",
        "word_order": {"value": word_order[0], "confidence": word_order[1], "evidence": word_order[2]},
        "setup": setup, "sources": [], "points": dev.points,
    }


NO32 = ("n/a", "high", "No 32-bit points")


# --------------------------------------------------------------------------- new devices
def se8650() -> dict:
    d = Dev()
    M, R1 = "modicon", "register1"
    d.sec("MEASURED")
    d.p("Room Temperature", "30001", M, "int16", units="degC/degF", notes="Input register 1. Units follow Network Units (40023).")
    d.p("Supply Temperature (UI22)", "30003", M, "int16", units="degC/degF")
    d.p("Room Humidity", "30004", M, "uint16", units="%RH")
    d.p("Remote Temperature (UI20)", "30006", M, "int16", units="degC/degF")
    d.p("CO2 Level", "30007", M, "uint16", units="ppm", notes="0-5000 ppm (CO2 models).")
    d.p("Outdoor Temperature", "30010", M, "int16", units="degC/degF")
    d.p("Effective Setpoint", "31040", M, "int16", units="degC/degF")
    d.p("Effective Occupancy", "35001", M, "uint16", notes="0 Occupied, 1 Unoccupied, 2 Override, 3 Standby.")
    d.p("Effective System Mode", "35050", M, "uint16", notes="0 Cool, 1 Heat.")
    d.p("Control Status", "40079", M, "uint16", notes="0 Off, 1 Cool, 2 Heat. Read only (FC03).")
    d.p("Model Number", "39006", M, "uint16")
    d.sec("OUTPUTS")
    d.p("Fan (G) Status", "10", R1, "coil", "coil", notes="Coil 10 (FC01). 0 Off, 1 On.")
    d.p("Cooling Stage 1 (Y1) Status", "11", R1, "coil", "coil")
    d.p("Cooling Stage 2 (Y2) Status", "12", R1, "coil", "coil")
    d.p("Heating Stage 1 (W1) Status", "13", R1, "coil", "coil")
    d.p("Heating Stage 2 / Reversing Valve (W2/OB) Status", "14", R1, "coil", "coil")
    d.p("Auxiliary Output (BO1) Status", "7", R1, "coil", "coil")
    d.p("PI Heating Demand", "48001", M, "uint16", units="%")
    d.p("PI Cooling Demand", "48002", M, "uint16", units="%")
    d.p("Economizer Demand", "48004", M, "uint16", units="%")
    d.p("UO11 Analog Output", "49001", M, "uint16", units="V", notes="0-10 V.")
    d.p("UO12 Analog Output", "49002", M, "uint16", units="V")
    d.sec("ALARMS & STATUS")
    d.p("Filter Alarm", "5001", R1, "coil", "coil", notes="Binary value, coil 5001 (FC01).")
    d.p("Service Alarm", "5002", R1, "coil", "coil")
    d.p("Window Alarm", "5003", R1, "coil", "coil")
    d.p("Local Motion (PIR)", "5004", R1, "coil", "coil", notes="0 No motion, 1 Motion.")
    d.p("Dehumidification Status", "5005", R1, "coil", "coil")
    d.p("UI16 Binary Input", "10001", M, "discrete", notes="0 Activated, 1 Not activated (as documented).")
    d.p("UI17 Binary Input", "10002", M, "discrete", notes="0 Activated, 1 Not activated (as documented).")
    d.sec("COMMANDS & SETPOINTS")
    d.p("System Mode", "40004", M, "uint16", access="RW", notes="0 Off, 1 Auto, 2 Cool, 3 Heat.")
    d.p("Occupancy Command", "40022", M, "uint16", access="RW", notes="0 Local occupancy, 1 Occupied, 2 Unoccupied.")
    d.p("Fan Mode", "40047", M, "uint16", access="RW", notes="0 On, 1 Auto, 2 Smart.")
    d.p("Occupied Cool Setpoint", "44001", M, "int16", access="RW", units="degC/degF", notes="Range 12-38 degC.")
    d.p("Occupied Heat Setpoint", "44002", M, "int16", access="RW", units="degC/degF", notes="Range 4-32 degC.")
    d.p("Unoccupied Cool Setpoint", "44003", M, "int16", access="RW", units="degC/degF")
    d.p("Unoccupied Heat Setpoint", "44004", M, "int16", access="RW", units="degC/degF")
    d.p("Standby Cool Setpoint", "44009", M, "int16", access="RW", units="degC/degF")
    d.p("Standby Heat Setpoint", "44010", M, "int16", access="RW", units="degC/degF")
    d.p("Dehumidification Setpoint", "44012", M, "uint16", access="RW", units="%RH")
    d.p("Supply Air Setpoint", "44054", M, "int16", access="RW", units="degC/degF")
    d.p("Network Units", "40023", M, "uint16", access="RW", notes="0 SI, 1 Imperial. Set to SI for degC on the BMS.")
    setup = [
        "Comms: Modbus RTU slave on the RS485 port shared with BACnet; choose Modbus in the controller's setup menu. COM address default 254, which disables Modbus: set an address first. Baud default Auto (4800-57600). Parity default None; with no parity the controller uses 2 stop bits, with odd/even 1 stop bit.",
        "Addressing: the guide lists the full Modicon address (30001, 44001…) and, for coils, the coil number (coil 10 = Fan status). ALC uses these as written.",
        "Scaling: the guide gives ranges but no multiplier. Compare Room Temperature with the display before trending, and set Network Units (40023) to SI.",
        "Covers the SE8650 (rooftop / heat pump). Other SE8000 models (SE8300 fan coil, SE8600 rooftop) have their own guides with different setpoint and output registers.",
    ]
    return device("schneider-se8650", "Schneider Electric", "SpaceLogic SE8650 room controller (rooftop / heat pump)",
                  "Schneider Electric SpaceLogic SE8650 room controller - Modbus RTU (integration guide v5, Aug 2020)",
                  "Thermostat / room controller", "Modbus RTU", setup, NO32, d)


def coolmaster() -> dict:
    d = Dev()
    R1 = "register1"
    d.sec("INDOOR UNIT (VA 1)")
    d.p("Operation Mode", "17", R1, "uint16", "holding_register", access="RW",
        notes="Base +0. 0 Cool, 1 Heat, 2 Auto, 3 Dry, 4 HAUX, 5 Fan, 6 HH, 8 VAM Auto, 9 VAM Bypass, 10 VAM Heat Exc, 11 VAM Normal.")
    d.p("Fan Speed", "18", R1, "uint16", "holding_register", access="RW",
        notes="Base +1. 0 Low, 1 Med, 2 High, 3 Auto, 4 Top, 5 Very Low, 7 VAM Super Hi, 8 VAM Lo FreshUp, 9 VAM Hi FreshUp.")
    d.p("Set Temperature", "19", R1, "uint16", "holding_register", access="RW", mult="0.1", units="degC", notes="Base +2, x10 degC.")
    d.p("On/Off Command", "20", R1, "uint16", "holding_register", access="RW", notes="Base +3. 0 Off, 1 On.")
    d.p("Filter Sign Reset", "21", R1, "uint16", "holding_register", access="RW", notes="Base +4.")
    d.p("Swing / Louvre", "22", R1, "uint16", "holding_register", access="RW", notes="Base +5. 0 Vertical, 1 30 deg, 2 45 deg, 3 60 deg, 4 Horizontal, 5 Auto, 6 Off.")
    d.p("Cooling Setpoint", "31", R1, "uint16", "holding_register", access="RW", mult="0.1", units="degC", notes="Base +14, x10 degC.")
    d.p("Heating Setpoint", "32", R1, "uint16", "holding_register", access="RW", mult="0.1", units="degC", notes="Base +15, x10 degC.")
    d.p("Room Temperature", "18", R1, "uint16", "input_register", mult="0.1", units="degC", notes="Input base +1, x10 degC.")
    d.p("Malfunction Code", "19", R1, "uint16", "input_register", notes="Input base +2. HVAC malfunction code; +3 holds the last two characters of the code string.")
    d.p("Set Temperature (feedback)", "21", R1, "uint16", "input_register", mult="0.1", units="degC", notes="Input base +4.")
    d.p("UID (line / unit)", "17", R1, "uint16", "input_register", notes="Input base +0. Bits 15-12 line, 11-8 X, 7-0 YY.")
    d.p("On/Off Status", "17", R1, "coil", "coil", notes="Coil base +0.")
    d.p("Filter Sign", "18", R1, "coil", "coil", notes="Coil base +1.")
    d.p("Inhibit", "20", R1, "coil", "coil", access="RW", notes="Coil base +3.")
    d.p("Thermo On / Demand", "17", R1, "discrete", notes="Discrete input base +0.")
    d.p("Indoor Unit Comms Failure", "18", R1, "discrete", notes="Discrete input base +1. 1 = indoor unit disconnected.")
    setup = [
        "One device per indoor unit. Each indoor unit gets a Virtual Address (VA) ('va auto' allocates them); its block of 16 registers starts at register (VA x 16) + 1. The points here are for VA 1 (registers 17-32). For VA n add 16 x (n - 1) to every register.",
        "Comms: default slave address 80 (0x50), 9600 8N1. Change with 'line myid' / 'line baud' (boot required) or in the EDGE Config web page. Modbus TCP is also available.",
        "Addressing: the guide shows the block start as 0x0011 for VA 1, which is register 17 (1-based); some integrators quote it as address 16. If every value reads one register out, use the Diagnose tool.",
        "All registers 16-bit unsigned; temperatures are degC x 10. Write commands with FC06, read with FC03 / FC04.",
    ]
    return device("coolautomation-coolmaster-va", "CoolAutomation", "CoolMasterNet / CoolMaster EDGE (per indoor unit)",
                  "CoolAutomation CoolMasterNet / CoolMaster EDGE VRF gateway - Modbus RTU / IP, one indoor unit (VA) block",
                  "Protocol gateway (VRF)", "Modbus RTU / TCP", setup, NO32, d)


def lochinvar() -> dict:
    d = Dev()
    M = "modicon"
    d.sec("MEASURED")
    d.p("Outlet Temperature", "30009", M, "int16", mult="0.1", units="degC")
    d.p("Inlet Temperature", "30010", M, "int16", mult="0.1", units="degC")
    d.p("Flue Temperature", "30011", M, "int16", mult="0.1", units="degC")
    d.p("Outlet Setpoint", "30008", M, "int16", mult="0.1", units="degC", notes="Resolution 0.5 degC.")
    d.p("System / Cascade Setpoint", "30004", M, "int16", mult="0.1", units="degC")
    d.p("Firing Rate", "30012", M, "uint16", units="%")
    d.p("Boiler Pump Speed", "30013", M, "uint16", units="%")
    d.p("System Pump Speed", "30005", M, "uint16", units="%")
    d.p("Cascade Total Power", "30006", M, "uint16", units="%")
    d.p("Cascade Current Power", "30007", M, "uint16", units="%")
    d.p("Boiler Status Code", "30014", M, "uint16", notes="Hex code; see the boiler service manual.")
    d.p("Boiler Blocking Code", "30015", M, "uint16")
    d.p("Boiler Lockout Code", "30016", M, "uint16")
    d.sec("STATUS")
    d.p("Flow Switch", "10002", M, "discrete")
    d.p("Gas Pressure Switch", "10003", M, "discrete")
    d.p("Air Pressure Switch", "10005", M, "discrete")
    d.p("Blocked Drain Switch", "10006", M, "discrete")
    d.p("Auto Reset High Limit", "10007", M, "discrete")
    d.p("Flame", "10008", M, "discrete")
    d.p("Run-time Contacts", "10033", M, "discrete")
    d.p("Alarm Contacts", "10034", M, "discrete")
    d.p("CH Pump", "10035", M, "discrete")
    d.p("DHW Pump", "10036", M, "discrete")
    d.p("Gas Valve", "10038", M, "discrete")
    d.p("System Pump", "10039", M, "discrete")
    d.sec("COMMANDS")
    d.p("BMS Configuration Word", "40001", M, "uint16", access="RW", notes="Bit set = boiler uses the BAS value instead of its own input.")
    d.p("Config: Boiler Enable from BAS", "40001", M, "bit", bit=0, access="RW")
    d.p("Config: Rate / Setpoint Command from BAS", "40001", M, "bit", bit=2, access="RW")
    d.p("Config: System Supply Temp from BAS", "40001", M, "bit", bit=4, access="RW")
    d.p("Config: Outdoor Temp from BAS", "40001", M, "bit", bit=5, access="RW")
    d.p("Room Thermostat 1 (enable)", "1", "register1", "coil", "coil", access="RW", notes="Coil 00001. 1 = call for heat.")
    d.p("Tank Thermostat", "5", "register1", "coil", "coil", access="RW", notes="Coil 00005.")
    d.p("Rate / Setpoint Command", "40003", M, "uint16", access="RW", units="%",
        notes="0-100 %. Modulation % or a setpoint, depending on BMS Type in the BMS setup menu.")
    d.p("Tank Setpoint", "40004", M, "int16", access="RW", mult="0.1", units="degC")
    d.p("Outdoor Temperature (from BAS)", "40006", M, "int16", access="RW", mult="0.1", units="degC")
    d.p("System Supply Temperature (from BAS)", "40007", M, "int16", access="RW", mult="0.1", units="degC")
    setup = [
        "Needs the Lochinvar Modbus communication board. Address by DIP switches 1-7 (max 127). DIP 9 baud: off 9600, on 19200. DIP 10 parity: off none (2 stop bits), on even (1 stop bit). DIP 8 selects degC (off) or degF (on) on the board.",
        "Temperatures are sent in degC x 10 (683 = 68.3 degC).",
        "Values written by the BAS (temperatures, 0-10 V rate) must be refreshed every few seconds; after the Modbus timeout (default 10 s, 5-120 s in Control Modes > MODBUS T/O) the boiler reverts to its own inputs. Enable commands must be refreshed at least every 4 minutes.",
        "Covers Knight 81-286, Knight XL 400-801, Armor, Outdoor Knight, AQUAS, FTXL, Wall Mount, Wall Hung and Shield models (Rev T instructions).",
    ]
    return device("lochinvar-knight-armor-modb", "Lochinvar", "Knight / Knight XL / Armor / FTXL (Modbus board)",
                  "Lochinvar Knight, Knight XL, Armor, FTXL, Shield boilers and water heaters - Modbus RTU communication board (Rev T)",
                  "Boiler", "Modbus RTU", setup, NO32, d)


def regio() -> dict:
    d = Dev()
    R1 = "register1"
    d.sec("MEASURED")
    d.p("Room Temperature", "11", R1, "int16", "input_register", mult="0.1", units="degC", notes="Scale factor 10.")
    d.p("Room Temperature (external sensor)", "12", R1, "int16", "input_register", mult="0.1", units="degC")
    d.p("Room Temperature (internal sensor)", "13", R1, "int16", "input_register", mult="0.1", units="degC")
    d.p("Change-over Temperature", "14", R1, "int16", "input_register", mult="0.1", units="degC")
    d.p("Supply Air Temperature", "47", R1, "int16", "input_register", mult="0.1", units="degC")
    d.p("Room CO2", "32", R1, "uint16", "input_register", units="ppm")
    d.p("Active Setpoint", "20", R1, "int16", "input_register", mult="0.1", units="degC", notes="Controller (PID) setpoint.")
    d.p("Setpoint Adjustment (knob)", "19", R1, "int16", "input_register", mult="0.1", units="K")
    d.p("Heating Output", "22", R1, "uint16", "input_register", units="%")
    d.p("Cooling Output", "23", R1, "uint16", "input_register", units="%")
    d.p("Unit State", "7", R1, "uint16", "input_register", notes="0 Off, 1 Unoccupied, 2 Stand-by, 3 Occupied, 4 Bypass.")
    d.p("Controller State", "8", R1, "uint16", "input_register", notes="0 Off, 1 Heating, 2 Cooling.")
    d.p("Fan Speed", "9", R1, "uint16", "input_register", notes="0 Off, 1-3 = speed 1-3.")
    d.p("Fan Switch Position", "6", R1, "uint16", "input_register", notes="0 Off, 1-3 speed, 4 Auto.")
    d.p("Model", "1", R1, "uint16", "input_register")
    d.sec("STATUS")
    d.p("Window Open", "13", R1, "discrete", notes="Discrete input 13.")
    d.p("Condensation Alarm", "14", R1, "discrete")
    d.p("Presence", "31", R1, "discrete")
    d.p("High Room Temperature Alarm", "32", R1, "discrete")
    d.p("Low Room Temperature Alarm", "33", R1, "discrete")
    d.p("Fan Speed 1 Running", "17", R1, "discrete")
    d.p("Fan Speed 2 Running", "18", R1, "discrete")
    d.p("Fan Speed 3 Running", "19", R1, "discrete")
    d.sec("COMMANDS & SETPOINTS")
    d.p("Central Operating Mode", "14", R1, "uint16", "holding_register", access="RW",
        notes="0 Off, 1 Unoccupied, 2 Stand-by, 3 Occupied, 5 No central control (default).")
    d.p("Fan Mode Select", "5", R1, "uint16", "holding_register", access="RW", notes="0 Off, 1-3 manual speed, 4 Auto (default).")
    d.p("Heating Setpoint (occupied)", "68", R1, "int16", "holding_register", access="RW", mult="0.1", units="degC", notes="Default 22 degC.")
    d.p("Cooling Setpoint (occupied)", "69", R1, "int16", "holding_register", access="RW", mult="0.1", units="degC", notes="Default 24 degC.")
    d.p("Heating Setpoint (unoccupied)", "71", R1, "int16", "holding_register", access="RW", mult="0.1", units="degC")
    d.p("Cooling Setpoint (unoccupied)", "72", R1, "int16", "holding_register", access="RW", mult="0.1", units="degC")
    d.p("Frost Protection Setpoint", "73", R1, "int16", "holding_register", access="RW", mult="0.1", units="degC")
    d.p("Setpoint Offset", "76", R1, "int16", "holding_register", access="RW", mult="0.1", units="K")
    d.p("Bypass (temporary occupancy)", "1", R1, "coil", "coil", access="RW", notes="Coil 1. Returns automatically after the bypass time.")
    d.p("Shutdown", "2", R1, "coil", "coil", access="RW", notes="Coil 2. 1 = shut the unit down.")
    setup = [
        "Covers the Regio Midi range (RC-C3O, RC-C3DOC, RC-CF…): not every model has every input or output.",
        "Addressing: the variable list numbers registers from 1 per table (type L,1 coil; L,2 discrete input; X/R,3 holding; X/R,4 input). ALC uses them as 1-based numbers. Confirm with Room Temperature (input 11) on site.",
        "Real values are sent as integers x scale factor; factor 10 means divide by 10.",
        "Comms: set the Modbus address (holding 44) and parity (holding 45: 0 none, 1 odd, 2 even (default), 3 none 1 stop bit) from the display menu or the Application tool.",
    ]
    return device("regin-regio-midi", "Regin", "Regio Midi RC-C3O / RC-C3DOC FCU room controller",
                  "Regin Regio Midi room / fan coil controllers (RC-C3O, RC-C3DOC…) - Modbus RTU variable list",
                  "FCU controller", "Modbus RTU", setup, NO32, d)


def novocon() -> dict:
    d = Dev()
    O = "offset0"
    H = "holding_register"
    d.sec("OPERATING")
    d.p("Flow Rate Setpoint", "33280", O, "float32", H, access="RW", units="%", notes="0-100 % (unit per 32788). Used when the actuator is in digital (bus) control.")
    d.p("Flow Rate Feedback", "33282", O, "float32", H, units="%", notes="From stem position; unit per 32789.")
    d.p("Position Feedback", "33294", O, "float32", H, units="%")
    d.p("Actuator Mode", "33284", O, "uint16", H, access="RW", notes="1 Normal, 2 Calibration, 3 Flush, 4 De-air, 5 Alarm.")
    d.p("Analog Control Input", "33216", O, "float32", H, units="V/mA")
    d.p("Analog Output Voltage", "33286", O, "float32", H, units="V")
    d.sec("ENERGY (with T1 / T2 sensors)")
    d.p("T1 Supply Temperature", "33218", O, "float32", H, units="degC")
    d.p("T2 Return Temperature", "33220", O, "float32", H, units="degC")
    d.p("Power", "33288", O, "float32", H, units="kW", notes="Positive heating, negative cooling.")
    d.p("Heating Energy", "33290", O, "float32", H, units="kWh")
    d.p("Cooling Energy", "33292", O, "float32", H, units="kWh")
    d.p("Volume", "33296", O, "float32", H, units="L")
    d.sec("INFORMATION")
    d.p("Actuator Temperature", "33796", O, "float32", H, units="degC")
    d.p("Operating Hours", "33798", O, "uint32", H, units="h")
    d.p("Lifetime Used", "33800", O, "uint32", H, units="%")
    d.p("Alarm & Warning Word (32-bit)", "33536", O, "uint32", H, notes="Bits 0-6 alarms, 16-26 warnings.")
    d.p("Alarm: No Control Signal", "33537", O, "bit", H, bit=0, notes="Alarm word bit 0 (low word, big-endian default).")
    d.p("Alarm: Error During Closing (valve blocked)", "33537", O, "bit", H, bit=1, notes="Alarm word bit 1.")
    d.p("Alarm: Calibration Error", "33537", O, "bit", H, bit=2, notes="Alarm word bit 2.")
    d.p("Alarm: Internal Error", "33537", O, "bit", H, bit=3, notes="Alarm word bit 3.")
    d.p("Alarm: Temperature Sensors Missing / Swapped", "33537", O, "bit", H, bit=6, notes="Alarm word bit 6.")
    d.p("Warning: Supply Voltage Too Low", "33536", O, "bit", H, bit=3, notes="Alarm word bit 19 (high word, big-endian default).")
    d.p("Warning: Communication Faults", "33536", O, "bit", H, bit=5, notes="Alarm word bit 21.")
    d.sec("CONFIGURATION (commissioning only)")
    d.p("Design Flow Rate", "32768", O, "float32", H, access="RW", notes="Persistent. Unit per 32787.")
    d.p("Selected Valve Type", "32802", O, "uint16", H, access="RW")
    d.p("Application Mode", "32810", O, "uint16", H, access="RW", notes="1 Analog control, 2 Digital (bus) control, 3-8 CO6 modes.")
    d.p("Control Fallback Time", "32770", O, "uint16", H, access="RW", units="min", notes="0-60 min, default 10.")
    d.p("Endian Type", "32794", O, "uint16", H, access="RW", notes="0 Big (default, high word first), 1 Little.")
    setup = [
        "Protocol: BACnet MS/TP or Modbus RTU, chosen by DIP switch or register 32808 (power cycle after a change). Modbus addresses are set manually by DIP switch: there is no automatic addressing for Modbus.",
        "Comms: auto baud (9600-115200) and auto parity by default.",
        "Addressing: the data sheet gives 0-based register addresses in hex and decimal (0x8200 = 33280). ALC adds 1: 33280 becomes 433281. Holding registers are read with FC03 (FC04 also works).",
        "Word order: FLOAT and LONG are big-endian (high word first) by default (32794 = 0), so ALC Reverse FLOAT = Yes. The alarm bit points assume this default.",
        "Configuration registers are stored in the actuator: write them once at commissioning, never cyclically.",
    ]
    return device("danfoss-novocon", "Danfoss", "NovoCon S / M / L / XL actuator (AB-QM PICV)",
                  "Danfoss NovoCon S / M / L / XL digital actuators for AB-QM pressure-independent control valves - Modbus RTU",
                  "Valve / Energy", "Modbus RTU", setup,
                  ("high_first", "high", "Data sheet: register 32794 Endian type, default 0 = Big (high word first) for FLOAT and LONG."), d)


# --------------------------------------------------------------------------- existing device fixes
def extend_optidrive(dev: dict) -> None:
    by = {p["name"]: p for p in dev["points"]}
    upd = {
        "VSD Speed Control": ("0.1", "Hz", "Register 2, frequency setpoint, signed: 500 = 50.0 Hz, negative = reverse. Limited by P1-01 / P1-02."),
        "VSD Current": ("0.1", "A", "Register 8: 100 = 10.0 A."),
        "VSD Frequency": ("0.1", "Hz", "Register 7: 500 = 50.0 Hz."),
        "VSD Power": ("0.01", "kW", "Register 10: 1000 = 10.00 kW."),
        "VSD Energy": ("", "kWh", "Register 32 kWh meter (rolls over into the MWh meter, register 33)."),
        "VSD Hours": ("", "h", "Register 34 running time, hours."),
        "VSD Control Word": ("", "", "Register 1: bit 0 run, bit 1 fast stop, bit 2 fault reset, bit 3 coast stop. Needs P1-12 = 4 (Modbus control)."),
        "VSD Status": ("", "", "Register 6 bit 0: 1 = drive enabled (running or standby)."),
        "VSD Fault": ("", "", "Register 6 bit 1: 1 = tripped. The high byte holds the trip code."),
        "VSD Remote Control": ("", "", "Register 6 bit 2: 1 = HAND, 0 = AUTO. Invert in the logic for 'in remote / auto'."),
    }
    for n, (m, u, note) in upd.items():
        if n in by:
            p = by[n]
            if m:
                p["mult"] = m
            if u:
                p["units"] = u
            if note not in p["notes"]:
                p["notes"] = (p["notes"] + " " + note).strip()
    if any(p["name"] == "Output Torque" for p in dev["points"]):
        return
    add = Dev()
    add.sec("MEASURED (vendor map)")
    R1, H = "register1", "holding_register"
    add.p("Output Torque", "9", R1, "uint16", H, mult="0.1", units="%")
    add.p("Digital Input Status", "11", R1, "uint16", H, notes="Bit 0 = DI1, bit 1 = DI2…")
    add.p("Analog Input 1", "20", R1, "uint16", H, notes="4096 = 100 %.")
    add.p("Analog Input 2", "21", R1, "uint16", H, notes="4096 = 100 %.")
    add.p("DC Bus Voltage", "23", R1, "uint16", H, units="V")
    add.p("Drive Temperature", "24", R1, "int16", H, units="degC")
    add.p("Relay Output Status", "29", R1, "uint16", H)
    add.p("kWh Meter (user, resettable)", "30", R1, "uint16", H, mult="0.1", units="kWh", notes="100 = 10.0 kWh.")
    add.p("MWh Meter", "33", R1, "uint16", H, units="MWh")
    add.p("Drive Status / Trip Code Word", "6", R1, "uint16", H, notes="Low byte status bits, high byte last trip code.")
    n0 = len(dev["points"])
    for i, p in enumerate(add.points):
        p["id"] = f"p{n0 + i + 1}"
    dev["points"].extend(add.points)
    dev["title"] = "Invertek Optidrive Eco (ODV-3) - Modbus RTU on the RJ45 port"
    dev["setup"] = [s for s in dev["setup"] if "LGR" not in s] + [
        "Comms: default 115200 baud, 8N1 (both selectable in the drive parameters), RS485 on the RJ45 port. All data are holding registers, FC03 / FC06 only. Register numbers are 1-based.",
        "For Modbus start/stop and speed set P1-12 = 4. No 32-bit points.",
    ]


def fill_acs580(lib: dict) -> None:
    src = next(d for d in lib["devices"] if d["id"] == "abb-ach580-vsd")
    dst = next(d for d in lib["devices"] if d["id"] == "abb-acs580-acq580-vsd")
    if dst["points"]:
        return
    dst["points"] = json.loads(json.dumps(src["points"]))
    for p in dst["points"]:
        p["status"] = "draft"
        p["evidence"] = []
        p["notes"] = (p["notes"] + " Same embedded fieldbus map as the ACH580.").strip()
    dst["word_order"] = dict(src["word_order"])
    dst["title"] = "ABB ACS580 / ACQ580 drive - embedded fieldbus (EFB) Modbus RTU, same map as ACH580"


# --------------------------------------------------------------------------- main
def main() -> None:
    lib = json.loads(BASE.read_text(encoding="utf-8"))
    devs = {d["id"]: d for d in lib["devices"]}
    for new in (se8650(), coolmaster(), lochinvar(), regio(), novocon()):
        if new["id"] in devs:
            lib["devices"] = [d for d in lib["devices"] if d["id"] != new["id"]]
        lib["devices"].append(new)
    devs = {d["id"]: d for d in lib["devices"]}
    extend_optidrive(devs["optidrive-vsd"])
    fill_acs580(lib)
    devs["schneider-pm5300-alc-sheet"]["title"] = "Schneider Electric PowerLogic PM5100 / PM5300 - BMS point set (Modbus TCP)"
    devs["moxa-e1200-series"]["title"] = "MOXA ioLogik E1210 16-channel digital input module (Modbus TCP)"
    devs["moxa-e1211-series"]["title"] = "MOXA ioLogik E1211 16-channel digital output module (Modbus TCP)"
    devs["danfoss-hvac-vsd"]["title"] = "Danfoss VLT HVAC Drive FC 102 - Modbus RTU (register = parameter x 10 - 1)"
    devs["optidrive-vsd"]["manufacturer"] = "Invertek"
    for i, (m, n) in NAMES.items():
        if i in devs:
            devs[i]["manufacturer"], devs[i]["name"] = m, n
    for i, text in DISAMBIGUATE.items():
        s = devs[i]["setup"]
        devs[i]["setup"] = [text] + [x for x in s if not x.startswith(text[:20])]
    for d in lib["devices"]:
        d["docs"] = links_for(d)
    unnamed = [d["id"] for d in lib["devices"] if d["id"] not in NAMES and d["id"] not in
               {"schneider-se8650", "coolautomation-coolmaster-va", "lochinvar-knight-armor-modb", "regin-regio-midi", "danfoss-novocon"}]
    assert not unnamed, unnamed
    public_copy(lib)
    BASE.write_text(json.dumps(lib, separators=(",", ":")))
    print(f"{len(lib['devices'])} devices, {sum(len(d['points']) for d in lib['devices'])} points")


if __name__ == "__main__":
    main()
