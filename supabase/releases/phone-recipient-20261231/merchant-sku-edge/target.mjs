const officialOrigin="https://siduoprotocol.com";
const officialApi="https://iboscmmfdiqrmahbeeqg.supabase.co";

// Independent kill switch. Matching the project URL alone never enables the pilot.
export function shopPilotTarget(url,switchValue){
 if(switchValue!=="enabled" || url!==officialApi) return null;
 return {origin:officialOrigin,endpoint:officialApi};
}

