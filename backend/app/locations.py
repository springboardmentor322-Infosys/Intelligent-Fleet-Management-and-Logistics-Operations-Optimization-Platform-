# name: (latitude, longitude, congestion 0..1). Simulated hubs; swap for a real maps API later.
LOCATIONS = {
    "Hyderabad": (17.385, 78.487, 0.8), "Vijayawada": (16.506, 80.648, 0.4), "Visakhapatnam": (17.687, 83.219, 0.4),
    "Warangal": (17.969, 79.594, 0.2), "Kurnool": (15.829, 78.037, 0.2), "Tirupati": (13.629, 79.420, 0.3),
    "Bangalore": (12.972, 77.595, 0.9), "Chennai": (13.083, 80.271, 0.8), "Coimbatore": (11.017, 76.956, 0.4),
    "Pune": (18.520, 73.857, 0.7), "Mumbai": (19.076, 72.878, 0.9), "Nagpur": (21.146, 79.088, 0.4),
}

# name: (state, short code). Used to describe where a vehicle is and to filter drivers by region.
REGIONS = {
    "Hyderabad": ("Telangana", "TG"), "Vijayawada": ("Andhra Pradesh", "AP"), "Visakhapatnam": ("Andhra Pradesh", "AP"),
    "Warangal": ("Telangana", "TG"), "Kurnool": ("Andhra Pradesh", "AP"), "Tirupati": ("Andhra Pradesh", "AP"),
    "Bangalore": ("Karnataka", "KA"), "Chennai": ("Tamil Nadu", "TN"), "Coimbatore": ("Tamil Nadu", "TN"),
    "Pune": ("Maharashtra", "MH"), "Mumbai": ("Maharashtra", "MH"), "Nagpur": ("Maharashtra", "MH"),
}
