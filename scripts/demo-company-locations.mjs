// Demo service locations use the city names and district spellings supported by the directory.
// The underlying GeoNames and geoBoundaries references are credited in assets/location-data.html.
const locationsByState = {
  "Kerala": [
    ["Kochi", "Ernakulam"], ["Thiruvananthapuram", "Thiruvananthapuram"],
    ["Kozhikode", "Kozhikode"], ["Thrissur", "Thrissur"], ["Kollam", "Kollam"],
    ["Palakkad", "Palakkad"], ["Alappuzha", "Alappuzha"], ["Kannur", "Kannur"],
    ["Malappuram", "Malappuram"], ["Kasaragod", "Kasaragod"], ["Kalpetta", "Wayanad"],
    ["Pathanamthitta", "Pathanamthitta"], ["Thodupuzha", "Idukki"], ["Kottayam", "Kottayam"],
  ],
  "Andhra Pradesh": [
    ["Visakhapatnam", "Visakhapatnam"], ["Guntur", "Guntur"], ["Kurnool", "Kurnool"],
    ["Srikakulam", "Srikakulam"],
  ],
  "Arunachal Pradesh": [
    ["Pasighat", "East Siang"], ["Tawang", "Tawang"],
  ],
  "Assam": [
    ["Guwahati", "Kamrup Metropolitan"], ["Dibrugarh", "Dibrugarh"], ["Jorhat", "Jorhat"],
    ["Silchar", "Cachar"], ["Tezpur", "Sonitpur"],
  ],
  "Bihar": [
    ["Patna", "Patna"], ["Gaya", "Gaya"], ["Muzaffarpur", "Muzaffarpur"],
    ["Darbhanga", "Darbhanga"], ["Bhagalpur", "Bhagalpur"],
  ],
  "Chandigarh": [
    ["Chandigarh", "Chandigarh"],
  ],
  "Chhattisgarh": [
    ["Raipur", "Raipur"], ["Bilaspur", "Bilaspur"], ["Durg", "Durg"], ["Jagdalpur", "Bastar"],
  ],
  "Delhi": [
    ["New Delhi", "New Delhi"],
  ],
  "Goa": [
    ["Panaji", "North Goa"], ["Margao", "South Goa"],
  ],
  "Gujarat": [
    ["Vadodara", "Vadodara"], ["Rajkot", "Rajkot"], ["Bhavnagar", "Bhavnagar"],
    ["Gandhinagar", "Gandhinagar"], ["Junagadh", "Junagadh"], ["Surat", "Surat"],
  ],
  "Haryana": [
    ["Faridabad", "Faridabad"], ["Panipat", "Panipat"], ["Hisar", "Hisar"],
    ["Karnal", "Karnal"],
  ],
  "Himachal Pradesh": [
    ["Shimla", "Shimla"], ["Dharamshala", "Kangra"], ["Solan", "Solan"],
  ],
  "Jammu and Kashmir": [
    ["Jammu", "Jammu"], ["Srinagar", "Srinagar"],
  ],
  "Jharkhand": [
    ["Ranchi", "Ranchi"], ["Dhanbad", "Dhanbad"], ["Deoghar", "Deoghar"],
  ],
  "Karnataka": [
    ["Bengaluru", "Bengaluru Urban"], ["Mangaluru", "Dakshina Kannada"],
    ["Hubballi", "Dharwad"], ["Udupi", "Udupi"],
  ],
  "Ladakh": [
    ["Kargil", "Kargil"],
  ],
  "Madhya Pradesh": [
    ["Indore", "Indore"], ["Bhopal", "Bhopal"], ["Gwalior", "Gwalior"],
    ["Jabalpur", "Jabalpur"], ["Ujjain", "Ujjain"],
  ],
  "Maharashtra": [
    ["Mumbai", "Mumbai Suburban"], ["Pune", "Pune"], ["Nagpur", "Nagpur"],
    ["Nashik", "Nashik"], ["Kolhapur", "Kolhapur"], ["Amravati", "Amravati"],
    ["Solapur", "Solapur"], ["Thane", "Thane"], ["Satara", "Satara"],
  ],
  "Manipur": [
    ["Thoubal", "Thoubal"],
  ],
  "Meghalaya": [
    ["Shillong", "East Khasi Hills"], ["Tura", "West Garo Hills"],
  ],
  "Mizoram": [
    ["Aizawl", "Aizawl"], ["Lunglei", "Lunglei"],
  ],
  "Nagaland": [
    ["Kohima", "Kohima"], ["Dimapur", "Dimapur"],
  ],
  "Odisha": [
    ["Bhubaneswar", "Khordha"], ["Cuttack", "Cuttack"], ["Rourkela", "Sundargarh"],
    ["Sambalpur", "Sambalpur"], ["Berhampur", "Ganjam"],
  ],
  "Puducherry": [
    ["Puducherry", "Puducherry"], ["Karaikal", "Karaikal"],
  ],
  "Punjab": [
    ["Ludhiana", "Ludhiana"], ["Amritsar", "Amritsar"], ["Jalandhar", "Jalandhar"],
    ["Patiala", "Patiala"],
  ],
  "Rajasthan": [
    ["Jaipur", "Jaipur"], ["Jodhpur", "Jodhpur"], ["Udaipur", "Udaipur"], ["Kota", "Kota"],
    ["Ajmer", "Ajmer"], ["Bikaner", "Bikaner"], ["Jaisalmer", "Jaisalmer"],
  ],
  "Tamil Nadu": [
    ["Chennai", "Chennai"], ["Coimbatore", "Coimbatore"], ["Madurai", "Madurai"],
    ["Tiruchirappalli", "Tiruchirappalli"], ["Salem", "Salem"],
    ["Tirunelveli", "Tirunelveli"], ["Erode", "Erode"], ["Thanjavur", "Thanjavur"],
    ["Vellore", "Vellore"],
  ],
  "Telangana": [
    ["Nizamabad", "Nizamabad"], ["Khammam", "Khammam"], ["Karimnagar", "Karimnagar"],
  ],
  "Tripura": [
    ["Agartala", "West Tripura"], ["Dharmanagar", "North Tripura"],
  ],
  "Uttar Pradesh": [
    ["Lucknow", "Lucknow"], ["Kanpur", "Kanpur Nagar"], ["Agra", "Agra"],
    ["Varanasi", "Varanasi"], ["Meerut", "Meerut"], ["Gorakhpur", "Gorakhpur"],
    ["Noida", "Gautam Buddha Nagar"], ["Bareilly", "Bareilly"],
  ],
  "Uttarakhand": [
    ["Dehradun", "Dehradun"], ["Haldwani", "Nainital"],
  ],
  "West Bengal": [
    ["Kolkata", "Kolkata"],
  ],
  "Andaman and Nicobar Islands": [
    ["Sri Vijaya Puram", "South Andaman"],
  ],
  "Dadra and Nagar Haveli and Daman and Diu": [
    ["Daman", "Daman"],
  ],
  "Lakshadweep": [
    ["Kavaratti", "Lakshadweep"],
  ],
};

export const demoCompanyLocations = Object.entries(locationsByState).flatMap(([state, places]) =>
  places.map(([city, district]) => ({ city, state, district }))
);
