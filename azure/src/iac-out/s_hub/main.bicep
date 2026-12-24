// Two spoke VNets joined by a Virtual WAN hub
param location string = resourceGroup().location

resource spokeA 'Microsoft.Network/virtualNetworks@2024-05-01' = {
  name: 'vnet-iac-spoke-a'
  location: location
  properties: {
    addressSpace: {
      addressPrefixes: [
        '10.61.0.0/16'
      ]
    }
    subnets: [
      {
        name: 'snet-app'
        properties: {
          addressPrefix: '10.61.1.0/24'
        }
      }
    ]
  }
}

resource spokeB 'Microsoft.Network/virtualNetworks@2024-05-01' = {
  name: 'vnet-iac-spoke-b'
  location: location
  properties: {
    addressSpace: {
      addressPrefixes: [
        '10.62.0.0/16'
      ]
    }
    subnets: [
      {
        name: 'snet-app'
        properties: {
          addressPrefix: '10.62.1.0/24'
        }
      }
    ]
  }
}

resource wan 'Microsoft.Network/virtualWans@2024-05-01' = {
  name: 'vwan-iac'
  location: location
  properties: {
    type: 'Standard'
  }
}

resource hub 'Microsoft.Network/virtualHubs@2024-05-01' = {
  name: 'vhub-iac'
  location: location
  properties: {
    addressPrefix: '10.60.0.0/23'
    sku: 'Standard'
    virtualWan: {
      id: wan.id
    }
  }
}

resource connA 'Microsoft.Network/virtualHubs/hubVirtualNetworkConnections@2024-05-01' = {
  parent: hub
  name: 'conn-spoke-a'
  properties: {
    remoteVirtualNetwork: {
      id: spokeA.id
    }
  }
}

resource connB 'Microsoft.Network/virtualHubs/hubVirtualNetworkConnections@2024-05-01' = {
  parent: hub
  name: 'conn-spoke-b'
  properties: {
    remoteVirtualNetwork: {
      id: spokeB.id
    }
  }
  dependsOn: [
    connA
  ]
}
