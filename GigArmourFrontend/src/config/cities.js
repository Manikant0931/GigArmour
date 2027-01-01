export const CITIES = [
  ["Delhi","Delhi","high",70],["Mumbai","Maharashtra","high",70],["Kolkata","West Bengal","high",70],["Chennai","Tamil Nadu","high",70],["Gurugram","Haryana","high",70],["Noida","Uttar Pradesh","high",70],["Patna","Bihar","high",70],["Ahmedabad","Gujarat","high",70],
  ["Bengaluru","Karnataka","medium",40],["Hyderabad","Telangana","medium",40],["Pune","Maharashtra","medium",40],["Jaipur","Rajasthan","medium",40],["Lucknow","Uttar Pradesh","medium",40],["Kochi","Kerala","medium",40],["Surat","Gujarat","medium",40],["Nagpur","Maharashtra","medium",40],
  ["Indore","Madhya Pradesh","low",20],["Bhopal","Madhya Pradesh","low",20],["Chandigarh","Chandigarh","low",20],["Coimbatore","Tamil Nadu","low",20],["Vadodara","Gujarat","low",20],["Visakhapatnam","Andhra Pradesh","low",20],["Thiruvananthapuram","Kerala","low",20],["Mysuru","Karnataka","low",20]
].map(([name,state,riskTier,weeklyPremiumInr])=>({name,state,riskTier,weeklyPremiumInr}));
